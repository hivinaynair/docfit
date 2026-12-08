import { HttpError, json, readJson, withProject } from "@/lib/server/http";
import { hasSubscription, isSubscription, pushPublicKey, removeSubscription, saveSubscription } from "@/lib/server/push";

/** Whether notifications are on, and whether this browser (?endpoint=) is already waiting. */
export const GET = withProject<{ projectId: string }>(async (req, { project }) => {
  const publicKey = pushPublicKey();
  const endpoint = new URL(req.url).searchParams.get("endpoint");
  return json({ publicKey, subscribed: !!publicKey && !!endpoint && (await hasSubscription(project.id, endpoint)) });
});

/** Tell this browser when the documents are ready. */
export const POST = withProject<{ projectId: string }>(async (req, { user, project }) => {
  if (!pushPublicKey()) throw new HttpError(404, "notifications_off", "Notifications aren't available.");
  const body = await readJson<{ subscription?: unknown }>(req);
  if (!isSubscription(body.subscription)) throw new HttpError(400, "bad_request", "Expected a push subscription.");
  await saveSubscription(project.id, user.id, body.subscription);
  return json({ subscribed: true });
});

/** Stop waiting. */
export const DELETE = withProject<{ projectId: string }>(async (req, { project }) => {
  const body = await readJson<{ endpoint?: unknown }>(req);
  if (typeof body.endpoint === "string") await removeSubscription(project.id, body.endpoint);
  return json({ subscribed: false });
});
