import type { ReactNode } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Footer bar (88px): note on the left, Previous + primary on the right. */
export function AppFooter({
  note,
  status,
  onPrevious,
  primaryLabel = "Continue",
  primaryEnabled = true,
  onPrimary,
  primaryArrow = true,
}: {
  note?: ReactNode;
  /** Centered status (Match: "5 matched"). */
  status?: ReactNode;
  onPrevious?: () => void;
  primaryLabel?: string;
  primaryEnabled?: boolean;
  onPrimary?: () => void;
  primaryArrow?: boolean;
}) {
  return (
    <footer className="box-border flex h-[88px] shrink-0 items-center justify-between gap-4 border-t border-border bg-white px-8">
      {status ?? <span className="flex-1 text-[13px] leading-[18px] text-text-muted">{note}</span>}
      <div className="flex items-center gap-3">
        {onPrevious && (
          <Button variant="secondary" onClick={onPrevious}>
            <ChevronLeft size={16} strokeWidth={2} aria-hidden />
            Previous
          </Button>
        )}
        <Button variant="primary" disabled={!primaryEnabled} onClick={onPrimary}>
          {primaryLabel}
          {primaryEnabled && primaryArrow && <ArrowRight size={16} strokeWidth={2} aria-hidden />}
        </Button>
      </div>
    </footer>
  );
}
