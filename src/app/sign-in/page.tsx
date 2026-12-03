import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SIGN_IN_MESSAGES } from "@/components/auth/sign-in-messages";
import { SignInScreen } from "@/components/auth/sign-in-screen";
import { getCurrentUser } from "@/lib/server/session";

export const metadata = { title: "Sign in · Docfit" };

type SearchParams = Promise<{ error?: string }>;

export default function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <SignInScreen
      notice={
        <Suspense fallback={null}>
          <Notice searchParams={searchParams} />
        </Suspense>
      }
    />
  );
}

/** Already signed in → projects; otherwise show why we're here, if a reason was given. */
async function Notice({ searchParams }: { searchParams: SearchParams }) {
  const [user, { error }] = await Promise.all([getCurrentUser().catch(() => null), searchParams]);
  if (user) redirect("/projects");
  if (!error) return null;
  return (
    <p role="alert" className="m-0 w-full rounded-lg bg-issue-subtle px-3.5 py-2.5 text-left text-[14px] leading-5 text-issue">
      {SIGN_IN_MESSAGES[error] ?? SIGN_IN_MESSAGES.failed}
    </p>
  );
}
