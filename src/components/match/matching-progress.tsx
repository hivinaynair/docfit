import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Place } from "@/lib/project/types";

/** "Matching your details" (MatchScreen state=matching). */
export function MatchingProgress({
  places,
  done,
  total,
  preview,
  onCancel,
}: {
  places: Place[];
  done: number;
  total: number;
  preview: Record<string, string>;
  onCancel: () => void;
}) {
  return (
    <main className="mx-auto box-border flex min-h-full max-w-[1120px] flex-wrap items-center justify-center gap-16 px-8 pt-12 pb-16">
      <div
        aria-hidden
        className="relative h-[500px] w-[372px] shrink-0 overflow-hidden rounded-[28px] border border-border bg-[#eef1f6] shadow-s"
      >
        <div
          className="mf-glow absolute -inset-[40%] blur-[18px]"
          style={{
            background:
              "radial-gradient(40% 40% at 12% 82%, #d9ef9a 0%, rgba(217,239,154,0) 70%), radial-gradient(38% 38% at 92% 18%, #f3cdb8 0%, rgba(243,205,184,0) 70%), radial-gradient(40% 40% at 88% 84%, #9fb4ee 0%, rgba(159,180,238,0) 70%), radial-gradient(40% 40% at 10% 12%, #dfe3ea 0%, rgba(223,227,234,0) 70%)",
          }}
        />
        <div className="absolute top-[26px] left-[26px] box-border flex h-[446px] w-[318px] flex-col gap-2.5 rounded-[6px] bg-white p-6 shadow-[0_10px_30px_rgba(20,33,61,.12)]">
          <div className="mb-2 flex items-center gap-3">
            <span className="size-[26px] rounded-full bg-[#e6ebf4]" />
            <span className="flex flex-1 flex-col items-center gap-1">
              <span className="h-1.5 w-[142px] rounded-[3px] bg-navy" />
              <span className="h-1 w-[90px] rounded-[2px] bg-border-strong" />
            </span>
          </div>
          {places.slice(0, 10).map((p) => (
            <div key={p.id} className="flex h-[26px] items-center gap-3">
              <span className="w-[74px] shrink-0 text-[9px] leading-3 text-text-2">{p.label}</span>
              <span className="relative box-border h-[26px] flex-1 rounded-[6px] border border-dashed border-border-input">
                {preview[p.id] !== undefined && <span className="mf-val">{preview[p.id]}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex w-[536px] max-w-full flex-col items-start gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="df-title">Matching your details</h1>
          <p className="df-lead">We&apos;re filling a sample page so you can see where everything goes.</p>
        </div>
        <div className="flex items-baseline gap-2.5" aria-live="polite">
          <span className="min-w-10 text-[56px] leading-[56px] font-bold tracking-[-0.02em] text-text">{done}</span>
          <span className="text-[18px] leading-[26px] text-text-2">of {total} places matched</span>
        </div>
        <Progress
          value={done}
          max={total || 1}
          aria-label="Matching progress"
          fillClassName="mf-bar"
        />
        <div className="box-border flex w-full items-start gap-3 rounded-xl bg-cloud px-5 py-4 text-[14px] leading-[21px] text-text-2">
          <Info size={20} strokeWidth={1.6} className="mt-px shrink-0" aria-hidden />
          <span>Next, you&apos;ll check each match. Anything we&apos;re not sure about will be highlighted for you.</span>
        </div>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </main>
  );
}
