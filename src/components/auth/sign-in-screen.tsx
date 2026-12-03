"use client";

import { useState, type ReactNode } from "react";
import { isAuthError } from "@neon/auth";
import { FileText, ScanSearch, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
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
    <div className="df-frame flex !h-auto min-h-dvh">
      <main className="box-border flex min-h-[calc(100dvh-32px)] w-full overflow-hidden rounded-[20px] bg-white shadow-app">
        {/* Left: sign in */}
        <section aria-labelledby="sign-in-title" className="flex w-full flex-col px-6 py-8 sm:px-12 lg:w-[46%] lg:max-w-[600px] lg:px-16">
          <span className="flex items-center gap-3">
            <span className="df-logo" aria-hidden />
            <strong className="text-[20px] leading-7 font-bold tracking-[-0.01em] text-navy">Docfit</strong>
          </span>

          <div className="my-auto flex w-full max-w-[420px] flex-col gap-8 py-12">
            <div className="flex flex-col gap-4">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-lime-tint px-3 py-1 text-[13px] leading-5 font-semibold text-leaf">
                <Sparkles className="size-3.5" aria-hidden />
                Spreadsheet in, documents out
              </span>
              <h1 id="sign-in-title" className="m-0 text-[34px] leading-[42px] font-bold tracking-[-0.02em] text-balance text-navy sm:text-[40px] sm:leading-[48px]">
                <span className="block">One template.</span>A finished document for <span className="whitespace-nowrap text-cobalt">every row</span>.
              </h1>
              <p className="m-0 text-[17px] leading-7 text-text-2">
                Upload a spreadsheet and the Word document you already use. Docfit finds the blanks, fills in one copy for each
                row and checks every page before you print or share.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {notice}
              {problem && (
                <p role="alert" className="m-0 w-full rounded-lg bg-issue-subtle px-3.5 py-2.5 text-left text-[14px] leading-5 text-issue">
                  {problem}
                </p>
              )}
              <Button
                variant="secondary"
                className="h-14 w-full gap-3 rounded-[14px] border-border-strong text-[16px] shadow-xs hover:border-border-input hover:bg-cloud"
                onClick={signIn}
                disabled={busy}
                data-testid="google-sign-in"
              >
                <GoogleMark />
                {busy ? "Opening Google…" : "Continue with Google"}
              </Button>
              <p className="m-0 text-[13px] leading-[18px] text-pretty text-text-muted">
                Your files are kept for 30 days after you last open a project, then deleted.
              </p>
            </div>

            <ul className="m-0 flex list-none flex-col gap-3 border-t border-border p-0 pt-6">
              <Point icon={<FileText className="size-4" />} text="Certificates, letters, report cards, ID cards: any Word file" />
              <Point icon={<ScanSearch className="size-4" />} text="Flags text that doesn't fit, missing values and repeated entries" />
              <Point icon={<ShieldCheck className="size-4" />} text="Only you can see your projects" />
            </ul>
          </div>
        </section>

        {/* Right: what Docfit does */}
        <aside aria-hidden className="relative hidden flex-1 overflow-hidden bg-navy lg:flex lg:items-center lg:justify-center">
          <Showcase />
        </aside>
      </main>
    </div>
  );
}

function Point({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <li className="flex items-start gap-3 text-[14px] leading-5 text-pretty text-text-2">
      <span className="mt-[-2px] flex size-6 flex-none items-center justify-center rounded-full bg-cobalt-subtle text-cobalt">{icon}</span>
      {text}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Illustration: spreadsheet → filled documents                       */
/* ------------------------------------------------------------------ */

const ROWS = [
  ["1041", "Riya Patil", "10", "B"],
  ["1042", "Aarav Kulkarni", "10", "B"],
  ["1043", "Sneha Deshmukh", "10", "B"],
  ["1044", "Kabir Joshi", "10", "B"],
  ["1045", "अनन्या पवार", "10", "B"],
];

function Showcase() {
  return (
    <div className="relative flex w-full max-w-[640px] flex-col items-center gap-10 px-12 py-16">
      {/* soft light */}
      <div className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-cobalt opacity-40 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-48 -left-32 size-[420px] rounded-full bg-cobalt-deep opacity-60 blur-[100px]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "22px 22px" }}
      />

      <div className="relative flex w-full items-center gap-5">
        {/* Spreadsheet */}
        <div className="w-[46%] rounded-xl bg-white p-3 shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
          <div className="mb-2 flex items-center gap-2 px-1">
            <span className="flex size-5 items-center justify-center rounded bg-[#1d7a46] text-[10px] font-bold text-white">X</span>
            <span className="text-[11px] font-semibold text-navy">class10_students.xlsx</span>
          </div>
          <div className="overflow-hidden rounded-md border border-border text-[10px] leading-[22px]">
            <div className="grid grid-cols-[34px_1fr_22px_18px] bg-cloud px-2 font-semibold text-text-2">
              <span>Roll</span>
              <span>Student name</span>
              <span>Std</span>
              <span>Div</span>
            </div>
            {ROWS.map((r, i) => (
              <div
                key={r[0]}
                className={`grid grid-cols-[34px_1fr_22px_18px] border-t border-border px-2 text-navy ${i === 1 ? "bg-lime-tint" : ""}`}
              >
                {r.map((c, j) => (
                  <span key={j} className="truncate">
                    {c}
                  </span>
                ))}
              </div>
            ))}
            <div className="border-t border-border px-2 text-text-muted">+ 35 more students</div>
          </div>
        </div>

        {/* Arrow */}
        <div className="flex flex-none flex-col items-center gap-1.5">
          <span className="flex size-10 items-center justify-center rounded-full bg-lime text-navy shadow-[0_0_0_6px_rgba(214,251,113,0.18)]">
            <Wand2 className="size-5" />
          </span>
        </div>

        {/* Stack of tickets */}
        <div className="relative h-[300px] flex-1">
          <DocCard className="absolute top-6 left-6 rotate-[7deg] opacity-60" name="Sneha Deshmukh" roll="1043" />
          <DocCard className="absolute top-3 left-3 rotate-[3.5deg] opacity-80" name="Riya Patil" roll="1041" />
          <DocCard className="absolute top-0 left-0" name="Aarav Kulkarni" roll="1042" highlight />
          <span className="absolute -right-2 -bottom-3 inline-flex items-center gap-1.5 rounded-full bg-lime px-3 py-1.5 text-[12px] font-bold text-navy shadow-[0_8px_20px_rgba(0,0,0,0.3)]">
            40 documents ready
          </span>
        </div>
      </div>

      <div className="relative flex flex-col items-center gap-2 text-center">
        <p className="m-0 text-[22px] leading-8 font-bold tracking-[-0.01em] text-white">Your template. Every row. No copy-paste.</p>
        <p className="m-0 max-w-[420px] text-[15px] leading-6 text-white/65">
          Docfit finds the blanks in your template, matches them to your columns and checks that everything fits.
        </p>
      </div>
    </div>
  );
}

function DocCard({ name, roll, highlight = false, className = "" }: { name: string; roll: string; highlight?: boolean; className?: string }) {
  const value = (text: string) => (
    <span className={`rounded-[3px] px-1 font-semibold text-navy ${highlight ? "bg-lime-tint ring-1 ring-lime" : ""}`}>{text}</span>
  );
  return (
    <div className={`w-full max-w-[230px] rounded-lg bg-white p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.35)] ${className}`}>
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">S</span>
        <div className="flex flex-col">
          <span className="text-[10px] leading-3 font-bold text-navy">Sunrise Public School</span>
          <span className="text-[8px] leading-3 text-text-muted">Pune · SSC Board</span>
        </div>
      </div>
      <div className="mt-2 rounded-sm bg-cobalt-subtle py-1 text-center text-[8px] font-bold tracking-wide text-cobalt-deep">CERTIFICATE OF MERIT</div>
      <div className="mt-2.5 grid grid-cols-[64px_1fr] gap-y-1.5 text-[9.5px] leading-4 text-text-2">
        <span>Student name</span>
        {value(name)}
        <span>Roll no.</span>
        {value(roll)}
        <span>Std / Div</span>
        {value("10 / B")}
        <span>Awarded for</span>
        {value("Science Olympiad")}
      </div>
      <div className="mt-3 flex flex-col gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 rounded-full bg-cloud" style={{ width: `${92 - i * 14}%` }} />
        ))}
      </div>
      <div className="mt-3 flex justify-between text-[7px] text-text-muted">
        <span className="border-t border-border-strong pt-0.5">Class teacher</span>
        <span className="border-t border-border-strong pt-0.5">Principal</span>
      </div>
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
