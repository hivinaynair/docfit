import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Footer bar (64px): tools or a note on the left, Back + primary on the right. */
export function AppFooter({
  note,
  status,
  start,
  extra,
  onPrevious,
  primaryLabel = "Continue",
  primaryEnabled = true,
  onPrimary,
  primaryArrow = true,
  showPrimary = true,
}: {
  note?: ReactNode;
  /** Status on the left (Match: "8 matched"). */
  status?: ReactNode;
  /** Controls on the left (Review: undo, redo, history). */
  start?: ReactNode;
  /** A quieter action before Back (Review: "Save as draft"). */
  extra?: ReactNode;
  onPrevious?: () => void;
  primaryLabel?: string;
  primaryEnabled?: boolean;
  onPrimary?: () => void;
  primaryArrow?: boolean;
  /** False when there is nothing to continue to (Match failed: Back only). */
  showPrimary?: boolean;
}) {
  return (
    <footer className="box-border flex h-16 shrink-0 items-center justify-between gap-4 border-t border-border bg-white px-6">
      {start ?? status ?? <span className="flex-1 text-[13px] leading-[18px] text-text-muted">{note}</span>}
      <div className="flex items-center gap-3">
        {extra}
        {onPrevious && (
          <Button variant="secondary" onClick={onPrevious}>
            <ArrowLeft size={16} strokeWidth={2} aria-hidden />
            Back
          </Button>
        )}
        {showPrimary && (
          <Button variant="primary" disabled={!primaryEnabled} onClick={onPrimary}>
            {primaryLabel}
            {primaryArrow && <ArrowRight size={16} strokeWidth={2} aria-hidden />}
          </Button>
        )}
      </div>
    </footer>
  );
}
