import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SignInScreen } from "@/components/auth/sign-in-screen";
import { getCurrentUser } from "@/lib/server/session";

export const metadata = { title: "Sign in · Docfit" };

export default function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Suspense fallback={<SignInScreen />}>
      <SignInGate searchParams={searchParams} />
    </Suspense>
  );
}

async function SignInGate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [user, { error }] = await Promise.all([getCurrentUser().catch(() => null), searchParams]);
  if (user) redirect("/projects");
  return <SignInScreen error={error ?? null} />;
}
