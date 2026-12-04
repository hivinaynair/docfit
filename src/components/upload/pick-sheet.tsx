"use client";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioMark, RadioOption } from "@/components/ui/radio-group";
import type { FileMeta, SheetInfo } from "@/lib/project/types";

/** A sheet with this many rows or fewer, next to a much longer one, is probably a helper list (like dropdown choices). */
const SHORT_ROWS = 5;

/** "Which sheet do you want to use?" (PickSheet board). */
export function PickSheet({
  file,
  sheets,
  selectedId,
  onSelect,
  onUse,
  onChooseAnother,
}: {
  file: FileMeta;
  sheets: SheetInfo[];
  selectedId: string;
  onSelect: (id: string) => void;
  onUse: () => void;
  onChooseAnother: () => void;
}) {
  // The sheet with the most rows is usually the list of people or items.
  const most = Math.max(0, ...sheets.map((s) => s.rowCount));
  const suggestedId = sheets.find((s) => s.rowCount === most && most > 0)?.id;
  return (
    <main className="mx-auto box-border flex max-w-[920px] flex-col gap-5 px-8 pt-12 pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 text-[32px] leading-10 font-bold tracking-[-0.01em]">Which sheet do you want to use?</h1>
        <p className="m-0 text-[14px] leading-5 text-text-2">
          <strong className="font-semibold text-text">{file.name}</strong> has {sheets.length} sheets. Pick the one with a row for each document you want to make.
        </p>
      </div>
      <div className="flex flex-col gap-5 rounded-xl border border-border bg-white p-5">
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-none p-0">
          <legend className="mb-3 block w-full p-0 text-[12px] leading-4 font-medium tracking-[0.02em] text-text-muted uppercase">
            Sheets in this spreadsheet
          </legend>
          <RadioGroup value={selectedId} onValueChange={onSelect} aria-label="Sheets in this spreadsheet">
            {sheets.map((s) => {
              const empty = s.rowCount === 0;
              const short = !empty && s.id !== suggestedId && s.rowCount <= SHORT_ROWS && most >= s.rowCount * 4;
              const cols = s.columns ?? [];
              return (
                <RadioOption key={s.id} value={s.id} disabled={empty} className="items-start py-3.5">
                  <span className="flex h-5 shrink-0 items-center">
                    <RadioMark />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <strong className={`text-[14px] leading-5 font-semibold ${empty ? "text-text-muted" : "text-text"}`}>
                        {s.name}
                      </strong>
                      {s.id === suggestedId && (
                        <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-white px-2.5 shadow-[inset_0_0_0_1px_var(--border)] text-[12px] leading-4 font-semibold tracking-[0.02em] text-cobalt-deep">
                          Suggested
                        </span>
                      )}
                    </span>
                    {cols.length > 0 && (
                      <span className="truncate text-[13px] leading-[18px] text-text-2" title={cols.join(", ")}>
                        Columns: {cols.slice(0, 6).join(" · ")}
                        {cols.length > 6 ? " …" : ""}
                      </span>
                    )}
                    {short && (
                      <span className="text-[13px] leading-[18px] text-text-muted">
                        Only a few rows. This is usually a helper list, not the main list.
                      </span>
                    )}
                  </span>
                  {empty ? (
                    <span className="df-pill">Empty</span>
                  ) : (
                    <span className="shrink-0 text-[13px] leading-5 text-text-2">
                      {s.rowCount} {s.rowCount === 1 ? "row" : "rows"}
                    </span>
                  )}
                </RadioOption>
              );
            })}
          </RadioGroup>
        </fieldset>
        <div className="df-row justify-end">
          <Button variant="secondary" onClick={onChooseAnother}>
            Choose another spreadsheet
          </Button>
          <Button variant="primary" onClick={onUse}>
            Use this sheet
          </Button>
        </div>
      </div>
    </main>
  );
}
