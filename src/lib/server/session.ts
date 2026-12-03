/**
 * The one place the app reads who is signed in.
 *
 * Production: Neon Auth's `getSession()`.
 * Tests only: when NODE_ENV !== "production" AND DOCFIT_FAKE_AUTH=1, a fake user
 * comes from the `docfit_fake_user` cookie (see fake-session.ts). The import sits
 * behind a NODE_ENV check that Next inlines at build time, so production bundles
 * don't contain the fake path at all (`npm run build` checks this).
 */
import { getAuth } from "@/lib/auth/server";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  if (process.env.NODE_ENV !== "production") {
    const { fakeSessionUser } = await import("./fake-session");
    const fake = await fakeSessionUser();
    if (fake !== undefined) return fake;
  }
  const { data } = await getAuth().getSession();
  const user = data?.user;
  if (!user?.id) return null;
  return { id: user.id, name: user.name || user.email || "You", email: user.email ?? "", image: user.image ?? null };
}

/** Initials for the avatar: "Sneha Kulkarni" → "SK". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const s = (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "");
  return (s || "?").toUpperCase();
}
