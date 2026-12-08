import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { AppBar } from "@/components/shell/app-bar";
import { Skel } from "@/components/shell/step-skeleton";
import { Button } from "@/components/ui/button";

/**
 * The projects page around its list: header, title and "New project". Needs no
 * data, so it renders at once; `account` and `children` stream in.
 */
export function ProjectsFrame({ account, children }: { account: ReactNode; children: ReactNode }) {
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className="df-app">
        <AppBar account={account} />
        <div className="df-dots df-scroll min-h-0 flex-1 overflow-y-auto">
          <main className="df-wrap !max-w-[880px] !pb-16">
            <div className="flex items-end justify-between gap-4">
              <div className="df-head">
                <h1>Your projects</h1>
                <p>
                  Projects are kept for 30 days after you last open them, then deleted with their files.
                </p>
              </div>
              <Button variant="primary" asChild>
                <Link href="/new">
                  <Plus size={18} strokeWidth={2} aria-hidden />
                  New project
                </Link>
              </Button>
            </div>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

/** The list while it loads: rows shaped like the real ones. */
export function ProjectsSkeleton() {
  return (
    <ul aria-busy="true" aria-label="Loading projects" data-testid="projects-skeleton" className="m-0 flex list-none flex-col gap-2.5 p-0">
      {[0.62, 0.48, 0.55].map((w, i) => (
        <li key={i} className="flex items-center gap-4 rounded-xl border border-border bg-white px-5 py-4 shadow-xs">
          <Skel className="size-10 !rounded-lg" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
            <Skel className="h-4" style={{ width: `${w * 100}%` }} />
            <Skel className="h-3 w-[58%]" />
          </span>
          <Skel className="size-9 !rounded-lg" />
        </li>
      ))}
    </ul>
  );
}

/** Where the account menu goes, until the user streams in. */
export function AccountSkeleton() {
  return <Skel className="size-8 !rounded-full" />;
}
