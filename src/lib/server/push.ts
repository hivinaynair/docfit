/**
 * "Notify me when it's ready": browser push notifications (Web Push with VAPID keys).
 * Off unless VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set; the button then stays hidden.
 */
import { and, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { getDb } from "@/lib/server/db";
import { projects, pushSubscriptions } from "@/lib/server/db/schema";

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { subject: process.env.VAPID_SUBJECT || "https://docfit-two.vercel.app", publicKey, privateKey };
}

/** The key browsers subscribe with, or null when notifications are off. */
export function pushPublicKey(): string | null {
  return vapid()?.publicKey ?? null;
}

/** Browsers' push services. The server POSTs to the endpoint, so it must be one of these. */
const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com"];

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith("." + h));
}

export function isSubscription(v: unknown): v is PushSubscriptionInput {
  const s = v as PushSubscriptionInput | null;
  return (
    !!s &&
    typeof s.endpoint === "string" &&
    s.endpoint.length < 2048 &&
    isPushEndpoint(s.endpoint) &&
    typeof s.keys?.p256dh === "string" &&
    typeof s.keys?.auth === "string" &&
    s.keys.p256dh.length < 256 &&
    s.keys.auth.length < 256
  );
}

export async function saveSubscription(projectId: string, userId: string, sub: PushSubscriptionInput) {
  await getDb()
    .insert(pushSubscriptions)
    .values({ projectId, userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({
      target: [pushSubscriptions.projectId, pushSubscriptions.endpoint],
      set: { p256dh: sub.keys.p256dh, auth: sub.keys.auth, userId },
    });
}

export async function removeSubscription(projectId: string, endpoint: string) {
  await getDb()
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.projectId, projectId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function hasSubscription(projectId: string, endpoint: string) {
  const [row] = await getDb()
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.projectId, projectId), eq(pushSubscriptions.endpoint, endpoint)))
    .limit(1);
  return !!row;
}

/** Tells everyone waiting on this project that its documents are ready, then forgets them. Never throws. */
export async function notifyReady(projectId: string, documentCount: number) {
  const details = vapid();
  const db = getDb();
  try {
    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.projectId, projectId));
    if (!subs.length) return;
    if (details) {
      const [project] = await db
        .select({ code: projects.code, name: projects.name })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (project) {
        const payload = JSON.stringify({
          title: "Your documents are ready",
          body: `${documentCount} ${documentCount === 1 ? "document" : "documents"} in “${project.name}” are ready to review.`,
          url: `/p/${project.code}/review`,
          tag: `docfit-${project.code}`,
        });
        await Promise.allSettled(
          subs.filter((s) => isPushEndpoint(s.endpoint)).map((s) =>
            webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
              vapidDetails: details,
              TTL: 60 * 60 * 24,
              urgency: "high",
              timeout: 10_000,
            })
          )
        );
      }
    }
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, subs.map((s) => s.id)));
  } catch (e) {
    console.error("notifyReady failed", e);
  }
}
