"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  RadioGroup,
  RadioMark,
  RadioOption,
} from "@/components/ui/radio-group";
import type { Spreadsheet } from "@/lib/project/types";

/** "Which row has your column names?" (Column names row board). Close or "Use row N". */
export function HeaderRowDialog({
  open,
  sheet,
  onOpenChange,
  onUse,
}: {
  open: boolean;
  sheet: Spreadsheet;
  onOpenChange: (open: boolean) => void;
  onUse: (row: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[640px] overflow-hidden !p-0 !gap-0"
        onOpenAutoFocus={(e) => {
          // Start on the chosen row rather than the close button.
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[role="radio"][data-state="checked"]')?.focus();
        }}
      >
        {open && <HeaderRowBody sheet={sheet} onUse={onUse} />}
      </DialogContent>
    </Dialog>
  );
}

function HeaderRowBody({
  sheet,
  onUse,
}: {
  sheet: Spreadsheet;
  onUse: (row: number) => void;
}) {
  const [row, setRow] = useState(String(sheet.headerRow));
  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-4 px-6 pt-6 pb-4">
        <div className="flex flex-col gap-1">
          <DialogTitle>Which row has your column names?</DialogTitle>
          <DialogDescription className="text-[13px] leading-5">
            Rows above it are ignored.
          </DialogDescription>
        </div>
        <DialogClose className="df-icon-btn -mt-2 -mr-2.5" aria-label="Close">
          <X size={18} strokeWidth={1.8} aria-hidden />
        </DialogClose>
      </div>
      {/* Only the rows scroll; the title and the buttons stay in view. */}
      <div className="df-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-4">
        <fieldset className="m-0 flex min-w-0 flex-col border-none p-0">
          <legend className="mb-2.5 block w-full p-0 text-[13px] leading-[18px] font-semibold text-text-muted">
            First rows of the sheet
          </legend>
          <RadioGroup
            value={row}
            onValueChange={setRow}
            aria-label="First rows of the sheet"
          >
            {sheet.previewRows.map((cells, i) => {
              const n = i + 1;
              const selected = String(n) === row;
              const filled = cells.filter((c) => c.trim());
              return (
                <RadioOption key={n} value={String(n)} className="py-2.5">
                  <RadioMark />
                  <strong className="w-[52px] shrink-0 text-[14px] leading-5 font-semibold text-text">
                    Row {n}
                  </strong>
                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] leading-[18px] ${selected ? "text-text" : "text-text-2"}`}
                  >
                    {filled.slice(0, 5).join(" · ")}
                    {filled.length > 5 ? " …" : ""}
                  </span>
                  {n === sheet.suggestedHeaderRow && (
                    <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-white px-2.5 text-[12px] leading-4 font-semibold text-cobalt-deep shadow-[inset_0_0_0_1px_var(--border)]">
                      Suggested
                    </span>
                  )}
                </RadioOption>
              );
            })}
          </RadioGroup>
        </fieldset>
      </div>
      <div className="df-row shrink-0 justify-end bg-white px-6 pt-2 pb-6">
        <Button variant="primary" onClick={() => onUse(Number(row))}>
          Use row {row}
        </Button>
      </div>
    </>
  );
}
