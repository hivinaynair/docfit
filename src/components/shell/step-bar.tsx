import Link from "next/link";
import { Fragment } from "react";
import { Check } from "lucide-react";
import { STEPS } from "@/lib/project/steps";
import type { StepId } from "@/lib/project/types";

/**
 * The five steps under the header. Done steps show a check and link back
 * when `hrefFor` returns a URL.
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
    <nav aria-label="Steps" className="flex shrink-0 justify-center bg-white px-6 pt-4 pb-3">
      <ol className="df-steps m-0 list-none p-0">
        {STEPS.map((s, i) => {
          const done = i < currentIndex;
          const isCurrent = i === currentIndex;
          const cls = done ? "df-step df-step--done" : isCurrent ? "df-step df-step--current" : "df-step";
          const mark = <b aria-hidden>{done ? <Check size={12} strokeWidth={3.2} /> : i + 1}</b>;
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
                  <button type="button" className={cls} onClick={() => onStep(s.id)}>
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
                <li aria-hidden className={`df-step-line ${done ? "df-step-line--done" : ""}`} />
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
