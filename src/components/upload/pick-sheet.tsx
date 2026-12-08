"use client";

import { TextButton } from "@/components/ui/button";
import { RadioGroup, RadioMark, RadioOption } from "@/components/ui/radio-group";
import type { SheetInfo } from "@/lib/project/types";

/** A sheet with this many rows or fewer, next to a much longer one, is probably a helper list (like dropdown choices). */
const SHORT_ROWS = 5;

/**
 * "Sheets in this spreadsheet" card (Pick a sheet board). The step's title
 * says how many sheets there are; "Continue" in the footer uses the picked one.
 */
export function PickSheet({
  sheets,
  selectedId,
  onSelect,
  onChooseAnother,
}: {
  sheets: SheetInfo[];
  selectedId: string;
  onSelect: (id: string) => void;
  onChooseAnother: () => void;
}) {
  // The sheet with the most rows is usually the list of people or items.
  const most = Math.max(0, ...sheets.map((s) => s.rowCount));
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-white p-5">
      <fieldset className="m-0 flex min-w-0 flex-col border-none p-0">
        <legend className="mb-2.5 block w-full p-0 text-[13px] leading-[18px] font-semibold text-text-muted">
          Sheets in this spreadsheet
        </legend>
        <RadioGroup value={selectedId} onValueChange={onSelect} aria-label="Sheets in this spreadsheet">
          {sheets.map((s) => {
            const empty = s.rowCount === 0;
            const short = !empty && s.rowCount < most && s.rowCount <= SHORT_ROWS && most >= s.rowCount * 4;
            const cols = s.columns ?? [];
            // One line: centred, as drawn. With details under the name, the mark sits by the name.
            const oneLine = cols.length === 0 && !short;
            return (
              <RadioOption key={s.id} value={s.id} disabled={empty} className={oneLine ? undefined : "items-start"}>
                <span className="flex h-5 shrink-0 items-center">
                  <RadioMark />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <strong className={`text-[14px] leading-5 font-semibold ${empty ? "text-text-muted" : "text-text"}`}>
                    {s.name}
                  </strong>
                  {cols.length > 0 && (
                    <span className="truncate text-[13px] leading-[18px] text-text-muted" title={cols.join(", ")}>
                      {cols.slice(0, 6).join(" · ")}
                      {cols.length > 6 ? " …" : ""}
                    </span>
                  )}
                  {short && (
                    <span className="text-[13px] leading-[18px] text-text-muted">
                      Only a few rows. Usually a helper list, not the main list.
                    </span>
                  )}
                </span>
                {empty ? (
                  <span className="df-pill">Empty</span>
                ) : (
                  <span className="shrink-0 text-[13px] leading-[18px] text-text-2">
                    {s.rowCount} {s.rowCount === 1 ? "row" : "rows"}
                  </span>
                )}
              </RadioOption>
            );
          })}
        </RadioGroup>
      </fieldset>
      <div className="flex justify-start">
        <TextButton onClick={onChooseAnother}>Choose another spreadsheet</TextButton>
      </div>
    </div>
  );
}
