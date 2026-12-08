import { Suspense } from "react";
import { Check } from "lucide-react";
import { BackButton } from "@/components/plans/back-button";
import { AccountMenu } from "@/components/shell/account-menu";
import { AppBar } from "@/components/shell/app-bar";
import { AccountSkeleton } from "@/components/projects/projects-frame";
import { config } from "@/lib/server/config";
import { me } from "@/lib/server/projects/state";
import { getCurrentUser } from "@/lib/server/session";

export const metadata = { title: "Plans · Docfit" };

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/** What the free plan includes, and what bigger plans will add. Linked from "See plans" (file too large). */
export default function PlansPage() {
  const free = [
    `Spreadsheets and templates up to ${mb(config.maxUploadBytes)}`,
    `Up to ${config.maxRows.toLocaleString("en-IN")} rows in a spreadsheet`,
    `${config.freeExportsPerMonth} downloads a month`,
    "Ask AI to fix pages that don't fit",
    `Projects kept ${config.retentionDays} days after last use`,
  ];
  const bigger = ["Bigger files and more rows", "More downloads each month", "Projects kept for longer"];
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className="df-app">
        <AppBar
          account={
            <Suspense fallback={<AccountSkeleton />}>
              <Account />
            </Suspense>
          }
        />
        <div className="df-dots df-scroll min-h-0 flex-1 overflow-y-auto">
          <main className="df-wrap !max-w-[880px]">
            <div className="df-head">
              <h1>Plans</h1>
              <p>Docfit is free while we&apos;re getting started. Here&apos;s what the free plan includes.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <section aria-labelledby="plan-free" className="df-card flex flex-col gap-5 p-6 shadow-[inset_0_0_0_1.5px_var(--cobalt)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 id="plan-free" className="m-0 text-[18px] leading-[26px] font-semibold text-navy">
                      Free
                    </h2>
                    <p className="m-0 text-[14px] leading-5 text-text-2">For a class or a small batch.</p>
                  </div>
                  <span className="rounded-full bg-cobalt-subtle px-2.5 py-1 text-[12px] leading-4 font-semibold text-cobalt-deep">
                    Your plan
                  </span>
                </div>
                <ul className="df-checklist m-0 p-0">
                  {free.map((f) => (
                    <li key={f}>
                      <span aria-hidden className="df-ok">
                        <Check size={14} strokeWidth={3} />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
              </section>
              <section aria-labelledby="plan-more" className="df-card flex flex-col gap-5 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 id="plan-more" className="m-0 text-[18px] leading-[26px] font-semibold text-navy">
                      Bigger plans
                    </h2>
                    <p className="m-0 text-[14px] leading-5 text-text-2">For a whole school or a large batch.</p>
                  </div>
                  <span className="rounded-full bg-cloud px-2.5 py-1 text-[12px] leading-4 font-semibold text-text-2">
                    Coming soon
                  </span>
                </div>
                <ul className="df-checklist m-0 p-0 text-text-2">
                  {bigger.map((f) => (
                    <li key={f}>
                      <span aria-hidden className="df-ok !bg-cloud !text-text-muted">
                        <Check size={14} strokeWidth={3} />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <p className="m-0 text-[14px] leading-5 text-text-2">
              Working with a file that&apos;s too big? Split the spreadsheet into smaller files, or save it as a .csv, which is
              usually much smaller.
            </p>
            <div>
              <BackButton />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return user ? <AccountMenu user={me(user)} size="sm" /> : <AccountSkeleton />;
}
