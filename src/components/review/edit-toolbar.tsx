"use client";

import { AlignCenter, AlignLeft, AlignRight, Move } from "lucide-react";
import { cn } from "cn";
import type { TextStyle } from "@/lib/project/types";

const BTN =
  "inline-flex size-9 items-center justify-center rounded-lg border-none bg-transparent text-[15px] leading-none font-bold text-white hover:bg-white/15 aria-pressed:bg-white/20 disabled:opacity-40 cursor-pointer";

const NEXT_ALIGN = { left: "center", center: "right", right: "left" } as const;

/** Dark text toolbar shown above a value being edited (ReviewScreen state=edit). */
export function EditToolbar({
  style,
  onChange,
}: {
  style: TextStyle | undefined;
  onChange: (patch: TextStyle) => void;
}) {
  const step = style?.sizeStep ?? 0;
  const align = style?.align ?? "left";
  const AlignIcon = align === "center" ? AlignCenter : align === "right" ? AlignRight : AlignLeft;
  // Keep focus in the text while using the toolbar.
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <span
      role="toolbar"
      aria-label="Text tools"
      className="absolute bottom-[calc(100%+10px)] -left-2.5 z-[6] flex items-center gap-1 rounded-lg bg-navy p-1 whitespace-nowrap shadow-m"
      onMouseDown={keep}
    >
      <button type="button" aria-label="Smaller text" className={BTN} disabled={step <= -3} onClick={() => onChange({ sizeStep: step - 1 })}>
        A&minus;
      </button>
      <button type="button" aria-label="Larger text" className={BTN} disabled={step >= 3} onClick={() => onChange({ sizeStep: step + 1 })}>
        A+
      </button>
      <button type="button" aria-label="Bold" aria-pressed={!!style?.bold} className={BTN} onClick={() => onChange({ bold: !style?.bold })}>
        B
      </button>
      <button
        type="button"
        aria-label="Italic"
        aria-pressed={!!style?.italic}
        className={cn(BTN, "font-[Georgia,serif] italic")}
        onClick={() => onChange({ italic: !style?.italic })}
      >
        I
      </button>
      <button
        type="button"
        aria-label={`Align: ${align}`}
        className={BTN}
        onClick={() => onChange({ align: NEXT_ALIGN[align] })}
      >
        <AlignIcon size={18} strokeWidth={2} aria-hidden />
      </button>
      <button type="button" aria-label="Move (coming soon)" className={BTN} disabled>
        <Move size={18} strokeWidth={2} aria-hidden />
      </button>
    </span>
  );
}
