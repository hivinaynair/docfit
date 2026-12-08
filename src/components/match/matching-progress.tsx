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
    <main className="df-wrap !max-w-[880px]">
      <div className="df-head">
        <h1>Match fields</h1>
        <p>Filling a sample page so you can see where everything goes.</p>
      </div>
      <div className="flex items-center gap-10">
      <div
        aria-hidden
        className="relative box-content h-[440px] w-[340px] shrink-0 overflow-hidden rounded-2xl border border-border bg-[#eef1f6]"
      >
        <div
          className="mf-glow absolute -inset-[40%] blur-[18px]"
          style={{
            background:
              "radial-gradient(40% 40% at 12% 82%, #d9ef9a 0%, rgba(217,239,154,0) 70%), radial-gradient(38% 38% at 92% 18%, #f3cdb8 0%, rgba(243,205,184,0) 70%), radial-gradient(40% 40% at 88% 84%, #9fb4ee 0%, rgba(159,180,238,0) 70%), radial-gradient(40% 40% at 10% 12%, #dfe3ea 0%, rgba(223,227,234,0) 70%)",
          }}
        />
        <div className="absolute top-6 left-6 box-border flex h-[392px] w-[292px] flex-col gap-2.5 rounded-[6px] bg-white p-5 shadow-[0_10px_30px_rgba(20,33,61,.12)]">
          <div className="mb-1.5 flex items-center gap-3">
            <span className="size-6 rounded-full bg-[#e6ebf4]" />
            <span className="flex flex-1 flex-col items-center gap-1">
              <span className="h-1.5 w-[130px] rounded-[3px] bg-navy" />
              <span className="h-1 w-[84px] rounded-[2px] bg-border-strong" />
            </span>
          </div>
          {places.slice(0, 11).map((p) => (
            <div key={p.id} className="flex h-[26px] items-center gap-3">
              <span className="w-[70px] shrink-0 text-[9px] leading-3 text-text-2">{p.label}</span>
              <span className="relative box-border h-[26px] flex-1 rounded-[6px] border border-dashed border-border-input">
                {preview[p.id] !== undefined && <span className="mf-val">{preview[p.id]}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-[1_1_0] flex-col items-start gap-5">
        <div className="flex items-baseline gap-2.5" aria-live="polite">
          <span className="min-w-8 text-[44px] leading-[48px] font-bold tracking-[-0.02em] text-text">{done}</span>
          <span className="text-[15px] leading-[22px] text-text-2">of {total} places matched</span>
        </div>
        <Progress
          value={done}
          max={total || 1}
          aria-label="Matching progress"
          className="h-2"
          fillClassName="mf-bar"
        />
        <div className="box-border flex w-full items-start gap-3 rounded-lg bg-cloud px-4 py-3.5 text-[14px] leading-5 text-text-2">
          <Info size={18} strokeWidth={1.6} className="mt-px shrink-0" aria-hidden />
          <span>Next, you&apos;ll check each match. Anything we&apos;re not sure about will be highlighted for you.</span>
        </div>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      </div>
    </main>
  );
}
