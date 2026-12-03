import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Full-page message: a project that doesn't exist, or a load that failed. */
export function ProblemScreen({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className="df-app">
        <header className="box-border flex h-[68px] shrink-0 items-center gap-3 border-b border-border bg-white px-8">
          <Link href="/projects" className="flex items-center gap-3 rounded-sm no-underline" aria-label="Docfit home">
            <span className="df-logo" aria-hidden />
            <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">Docfit</strong>
          </Link>
        </header>
        <main className="df-dots flex flex-1 items-center justify-center p-8">
          <section className="flex max-w-[460px] flex-col items-center gap-4 rounded-2xl border border-border bg-white px-10 py-9 text-center shadow-m">
            <h1 className="m-0 text-[22px] leading-7 font-bold text-navy">{title}</h1>
            <p className="m-0 text-[16px] leading-6 text-text-2">{body}</p>
            <div className="flex gap-3">
              {action && (
                <Button variant="primary" onClick={action.onClick}>
                  {action.label}
                </Button>
              )}
              <Button variant={action ? "secondary" : "primary"} asChild>
                <Link href="/projects">Your projects</Link>
              </Button>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
