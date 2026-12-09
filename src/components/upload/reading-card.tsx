import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatSize } from "@/lib/project/files";
import type { FileMeta } from "@/lib/project/types";
import { FileIcon } from "./illustrations";

/** "Reading your spreadsheet/template" card with checklist (Reading board). */
export function ReadingCard({
  file,
  stages,
  stage,
  fraction,
  onCancel,
}: {
  file: FileMeta;
  stages: string[];
  stage: number;
  fraction: number;
  onCancel: () => void;
}) {
  return (
    <div className="df-card flex flex-col gap-5 p-6">
      <div className="flex items-center gap-3.5">
        <span className="df-filetile">
          <FileIcon />
        </span>
        <div className="flex flex-1 flex-col gap-0.5">
          <strong className="text-[16px] leading-6 font-semibold text-navy">{file.name}</strong>
          <span className="text-[13px] leading-[18px] text-text-2">{formatSize(file.size)}</span>
        </div>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <Progress value={Math.round(fraction * 100)} aria-label="Reading progress" className="h-2 !max-w-none" />
      <ChecklistProgress items={stages} current={stage} />
    </div>
  );
}

/** Checklist where items before `current` are done, `current` spins, later ones wait. */
export function ChecklistProgress({ items, current }: { items: string[]; current: number }) {
  return (
    <ul className="df-checklist" aria-live="polite">
      {items.map((label, i) => (
        <li key={label}>
          {i < current ? (
            <span className="df-ok">
              <Check size={13} strokeWidth={3} aria-hidden />
            </span>
          ) : i === current ? (
            <span className="inline-flex size-6 items-center justify-center">
              <svg className="df-spin" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 3a9 9 0 0 1 9 9" stroke="#14213d" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </span>
          ) : (
            <span className="box-border size-6 shrink-0 rounded-full border-[1.5px] border-border-strong" />
          )}
          <span className={i === current ? "font-bold text-navy" : i > current ? "text-text-muted" : undefined}>
            {label}
            {i < current && <span className="df-sr"> (done)</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Static "What we found" checklist item: a plain green tick (the lime circle is kept for the page title). */
export function FoundItem({ children }: { children: React.ReactNode }) {
  return (
    <li>
      <span className="inline-flex size-6 shrink-0 items-center justify-center text-leaf">
        <Check size={18} strokeWidth={2.6} aria-hidden />
      </span>
      <span>{children}</span>
    </li>
  );
}
