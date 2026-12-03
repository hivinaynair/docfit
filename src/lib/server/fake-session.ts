/**
 * TEST-ONLY fake session. Never reachable in production:
 *  1. session.ts and proxy.ts only import this behind `process.env.NODE_ENV !== "production"`,
 *     which Next inlines at build time, so production bundles drop it;
 *  2. it also checks NODE_ENV and DOCFIT_FAKE_AUTH=1 again at runtime;
 *  3. next.config.ts refuses to build with DOCFIT_FAKE_AUTH set, and
 *     scripts/check-build.mjs fails the build if this cookie name appears in the output.
 *
 * Cookie value: `<userId>` or `<userId>|<name>|<email>` (URL-encoded).
 */
import { cookies } from "next/headers";
import type { SessionUser } from "./session";

export const FAKE_COOKIE = "docfit_fake_user";

export function fakeAuthEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DOCFIT_FAKE_AUTH === "1";
}

export function parseFakeUser(raw: string | undefined): SessionUser | null {
  if (!raw) return null;
  const [id, name, email] = decodeURIComponent(raw).split("|");
  if (!id || !/^[\w.-]{1,64}$/.test(id)) return null;
  return { id, name: name || `Test ${id}`, email: email || `${id}@example.test`, image: null };
}

/** undefined = fake auth is off (use the real session); null = fake auth on, nobody signed in. */
export async function fakeSessionUser(): Promise<SessionUser | null | undefined> {
  if (!fakeAuthEnabled()) return undefined;
  return parseFakeUser((await cookies()).get(FAKE_COOKIE)?.value);
}
