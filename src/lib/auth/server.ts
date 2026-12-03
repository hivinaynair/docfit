/**
 * Neon Managed Better Auth (Google sign-in only; email/password is switched off
 * in the Neon Console). Created lazily so `next build` works without the env vars.
 *
 * App code must not read the session from here directly: use `getCurrentUser()`
 * in `src/lib/server/session.ts`, the one seam for sessions.
 */
import { createNeonAuth } from "@neon/auth/next/server";

type NeonAuth = ReturnType<typeof createNeonAuth>;

let instance: NeonAuth | null = null;

export function getAuth(): NeonAuth {
  if (!instance) {
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    const secret = process.env.NEON_AUTH_COOKIE_SECRET;
    if (!baseUrl || !secret) throw new Error("NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET must be set");
    instance = createNeonAuth({
      baseUrl,
      cookies: { secret, sameSite: "lax" },
    });
  }
  return instance;
}
