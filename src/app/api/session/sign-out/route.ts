/**
 * Clears the dev-only fake session cookie (tests). Real sign-out goes through
 * Neon Auth (`authClient.signOut()`); in production this route does nothing.
 */
export async function POST() {
  const res = new Response(null, { status: 204 });
  if (process.env.NODE_ENV !== "production") {
    const { FAKE_COOKIE } = await import("@/lib/server/fake-session");
    res.headers.append("Set-Cookie", `${FAKE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`);
  }
  return res;
}
