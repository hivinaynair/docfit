/**
 * Optimistic route protection: pages need a session, otherwise → /sign-in.
 * The home page (/) is the public landing page.
 * API routes are passed through on purpose: every route handler checks the
 * session and project ownership itself and answers 401/404 (never rely on this
 * file alone).
 */
import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

export default async function proxy(request: NextRequest) {
  // API routes check the session themselves; the home page is public.
  if (request.nextUrl.pathname.startsWith("/api/") || request.nextUrl.pathname === "/") return NextResponse.next();

  if (process.env.NODE_ENV !== "production") {
    const { fakeAuthEnabled, parseFakeUser, FAKE_COOKIE } = await import("@/lib/server/fake-session");
    if (fakeAuthEnabled()) {
      if (parseFakeUser(request.cookies.get(FAKE_COOKIE)?.value)) return NextResponse.next();
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }
  }

  return getAuth().middleware({ loginUrl: "/sign-in" })(request);
}

export const config = {
  matcher: [
    // Everything except the sign-in page, auth + cron APIs, storage links (signed), Workflow's internal routes and static files.
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|sign-in|api/auth|api/cron|_storage/|\\.well-known/workflow/|samples/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|mjs|js|css|woff2?)$).*)",
  ],
};
