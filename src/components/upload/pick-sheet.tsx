"use client";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioMark, RadioOption } from "@/components/ui/radio-group";
import type { FileMeta, SheetInfo } from "@/lib/project/types";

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
  return (
    <main className="mx-auto box-border flex max-w-[920px] flex-col gap-5 px-8 pt-12 pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 text-[32px] leading-10 font-bold tracking-[-0.01em]">Which sheet do you want to use?</h1>
        <p className="m-0 text-[14px] leading-5 text-text-2">
          <strong className="font-semibold text-text">{file.name}</strong> has {sheets.length} sheets. Pick one.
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
              return (
                <RadioOption key={s.id} value={s.id} disabled={empty}>
                  <RadioMark />
                  <strong className={`flex-1 text-[14px] leading-5 font-semibold ${empty ? "text-text-muted" : "text-text"}`}>
                    {s.name}
                  </strong>
                  {empty ? (
                    <span className="df-pill">Empty</span>
                  ) : (
                    <span className="text-[13px] leading-[18px] text-text-2">{s.rowCount} rows</span>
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
