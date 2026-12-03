/**
 * The one place the app reads who is signed in.
 *
 * Production: Neon Auth's `getSession()`.
 * Local tests only: a fake user from a dev cookie (see fake-session.ts for the
 * flag and the cookie). The import sits behind a NODE_ENV check that Next
 * inlines at build time, so production bundles don't contain the fake path at
 * all; `npm run build` fails if they do (scripts/check-build.mjs).
 */
import { connection } from "next/server";
import { cache } from "react";
import { getAuth } from "@/lib/auth/server";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

/** Who is signed in. Read once per request (shared by every component that asks). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Per-request data: never part of a prerender.
  await connection();
  if (process.env.NODE_ENV !== "production") {
    const { fakeSessionUser } = await import("./fake-session");
    const fake = await fakeSessionUser();
    if (fake !== undefined) return fake;
  }
  const { data } = await getAuth().getSession();
  const user = data?.user;
  if (!user?.id) return null;
  return { id: user.id, name: user.name || user.email || "You", email: user.email ?? "", image: user.image ?? null };
});

/** Initials for the avatar: "Sneha Kulkarni" → "SK". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const s = (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "");
  return (s || "?").toUpperCase();
}
