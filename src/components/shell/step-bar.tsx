import Link from "next/link";
import { Fragment } from "react";
import { Check } from "lucide-react";
import { STEPS } from "@/lib/project/steps";
import type { StepId } from "@/lib/project/types";

/**
 * The five-step bar under the header (mapping board Header).
 * Done steps link back when `hrefFor` returns a URL.
 */
export function StepBar({
  current,
  hrefFor,
  onStep,
}: {
  current: StepId;
  hrefFor?: (step: StepId) => string | null;
  onStep?: (step: StepId) => void;
}) {
  const currentIndex = STEPS.findIndex((s) => s.id === current);
  return (
    <nav
      aria-label="Steps"
      className="flex justify-center border-b border-border bg-white px-8 py-3"
    >
      <ol className="df-steps m-0 list-none">
        {STEPS.map((s, i) => {
          const done = i < currentIndex;
          const isCurrent = i === currentIndex;
          const cls = done ? "df-step df-step--done" : isCurrent ? "df-step df-step--current" : "df-step";
          const mark = <b>{done ? <Check size={12} strokeWidth={3} aria-hidden /> : i + 1}</b>;
          const href = done ? hrefFor?.(s.id) : null;
          return (
            <Fragment key={s.id}>
              <li className="contents">
                {done && href ? (
                  <Link href={href} className={cls}>
                    {mark}
                    {s.label}
                    <span className="df-sr"> (done)</span>
                  </Link>
                ) : done && onStep ? (
                  <button type="button" className={`${cls} border-none bg-transparent`} onClick={() => onStep(s.id)}>
                    {mark}
                    {s.label}
                    <span className="df-sr"> (done)</span>
                  </button>
                ) : (
                  <span
                    className={cls}
                    aria-current={isCurrent ? "step" : undefined}
                    data-testid={isCurrent ? "step-current" : undefined}
                  >
                    {mark}
                    {s.label}
                    {done && <span className="df-sr"> (done)</span>}
                  </span>
                )}
              </li>
              {i < STEPS.length - 1 && (
                <li aria-hidden className="h-px w-6 shrink-0 bg-border-strong max-[1180px]:w-3" />
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
