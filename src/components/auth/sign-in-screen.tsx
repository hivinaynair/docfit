"use client";

import { useState, type ReactNode } from "react";
import { isAuthError } from "@neon/auth";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { SIGN_IN_MESSAGES } from "./sign-in-messages";


/**
 * Sign-in page body: Google only. `preview` keeps the button inert (states gallery).
 * `notice` is a server-rendered slot (the ?error= message, the signed-in redirect).
 */
export function SignInScreen({ error, notice, preview = false }: { error?: string | null; notice?: ReactNode; preview?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(error ? (SIGN_IN_MESSAGES[error] ?? SIGN_IN_MESSAGES.failed) : null);

  const signIn = async () => {
    if (preview) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await authClient.signIn.social({ provider: "google", callbackURL: "/new" });
      if (res?.error) throw res.error;
      // On success the browser is already on its way to Google.
    } catch (e) {
      setBusy(false);
      setProblem(isAuthError(e) && e.message ? `${SIGN_IN_MESSAGES.failed} (${e.message})` : SIGN_IN_MESSAGES.failed);
    }
  };

  return (
    <div className="df-frame flex min-h-dvh items-center justify-center">
      <main className="df-dots box-border flex min-h-[calc(100dvh-32px)] w-full items-center justify-center rounded-[20px] p-8">
        <section
          aria-labelledby="sign-in-title"
          className="box-border flex w-full max-w-[440px] flex-col items-center gap-6 rounded-2xl border border-border bg-white px-10 pt-10 pb-8 text-center shadow-l"
        >
          <span className="flex items-center gap-3">
            <span className="df-logo" aria-hidden />
            <strong className="text-[22px] leading-7 font-bold tracking-[-0.01em] text-navy">Docfit</strong>
          </span>
          <div className="flex flex-col gap-2">
            <h1 id="sign-in-title" className="m-0 text-[24px] leading-8 font-bold text-navy">
              Sign in to make your documents
            </h1>
            <p className="m-0 text-[16px] leading-6 text-text-2">
              Put your class spreadsheet into your template and get one document per student.
            </p>
          </div>
          {notice}
          {problem && (
            <p role="alert" className="m-0 w-full rounded-lg bg-issue-subtle px-3.5 py-2.5 text-left text-[14px] leading-5 text-issue">
              {problem}
            </p>
          )}
          <Button variant="secondary" className="h-12 w-full gap-3 text-[16px]" onClick={signIn} disabled={busy} data-testid="google-sign-in">
            <GoogleMark />
            {busy ? "Opening Google…" : "Continue with Google"}
          </Button>
          <p className="m-0 text-[13px] leading-[18px] text-text-muted">
            Your files are kept for 30 days after you last open a project, then deleted.
          </p>
        </section>
      </main>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
