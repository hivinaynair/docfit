import { Bell, BellRing, Check } from "lucide-react";
import { Button, TextButton } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

const ROW = "flex gap-1.5";
const BAR = "mt-[7px] h-2.5 flex-1 rounded-[3px]";
const DOTS = ["#8fa8ee", "#f2a47c", "#b7d65a"];

/** "Preparing your documents" (ReviewPreparing board). */
export function ReviewPreparing({
  ready,
  total,
  notify,
  onToggleNotify,
  onCancel,
}: {
  ready: number;
  total: number;
  notify: boolean;
  onToggleNotify: () => void;
  onCancel: () => void;
}) {
  // ~3 documents a second in the mock; a real backend can send an estimate.
  const secondsLeft = Math.max(0, Math.ceil((total - ready) / 3));
  const left =
    secondsLeft === 0
      ? "Almost done"
      : secondsLeft < 60
        ? "Less than a minute left"
        : `About ${Math.round(secondsLeft / 60)} min left`;

  return (
    <main className="df-wrap max-w-[872px] items-center gap-6 px-8 pt-8 pb-10">
      <PreparingIllustration />
      <div className="df-head">
        <h1>Preparing your documents</h1>
        <p>We&apos;re putting your spreadsheet into your template and checking each page as we go.</p>
      </div>
      <div className="flex w-full max-w-[680px] flex-col gap-2.5">
        <Progress
          value={ready}
          max={total || 1}
          aria-label="Preparing progress"
          className="max-w-none"
        />
        <div className="flex justify-between text-[16px] leading-6 text-text-2" aria-live="polite">
          <span>
            <strong className="text-navy">{ready}</strong> of {total} ready
          </span>
          <span>{left}</span>
        </div>
      </div>
      <div className="flex flex-col items-center gap-3">
        <Button variant={notify ? "secondary" : "primary"} onClick={onToggleNotify} aria-pressed={notify}>
          {notify ? <BellRing size={18} strokeWidth={1.8} aria-hidden /> : <Bell size={18} strokeWidth={1.8} aria-hidden />}
          <span>{notify ? "We'll let you know" : "Notify me when it's ready"}</span>
        </Button>
        <span className="text-[16px] leading-6 text-text-2">You can close this page. Your work is saved.</span>
      </div>
      <TextButton className="text-text-2" onClick={onCancel}>
        Cancel
      </TextButton>
    </main>
  );
}

function PreparingIllustration() {
  return (
    <div className="df-glow h-[300px] w-full" aria-hidden>
      <div className="absolute top-0 left-1/2 h-full w-[808px] -translate-x-1/2">
        <div className="absolute top-[62px] left-[58px] box-border h-[196px] w-[168px] rounded-xl bg-white p-3.5 shadow-[0_8px_24px_rgba(20,33,61,.12)]">
          {Array.from({ length: 6 }, (_, r) => (
            <span key={r} className={ROW}>
              {[0, 1, 2].map((c) => (
                <span key={c} className={BAR} style={{ background: r === 0 ? "#14213d" : "#e9edf4" }} />
              ))}
            </span>
          ))}
        </div>
        <Caption left={58} width={168}>
          Your spreadsheet
        </Caption>
        <Dots left={246} top={155} />
        <div className="absolute top-14 left-[318px] box-border h-[196px] w-[154px] rounded-xl bg-white p-3.5 shadow-[0_8px_24px_rgba(20,33,61,.12)]">
          <PageHead />
          {["100%", "100%", "100%", "60%"].map((w, i) => (
            <span key={i} className="mt-2 block h-[18px] rounded-[5px] border border-dashed border-[#b9c2d3]" style={{ width: w }} />
          ))}
        </div>
        <Caption left={318} width={154}>
          Your template
        </Caption>
        <Dots left={502} top={153} />
        <div className="absolute top-[58px] left-[612px] box-border h-[196px] w-[150px] rounded-xl bg-white p-3.5 shadow-[0_8px_24px_rgba(20,33,61,.12)]">
          <PageHead />
          {["100%", "100%", "100%", "60%"].map((w, i) => (
            <span key={i} className="mt-2 block h-4 rounded-[5px] bg-[#eef1f6]" style={{ width: w }} />
          ))}
        </div>
        <Caption left={588} width={198}>
          Your documents
        </Caption>
        <span className="absolute top-[214px] left-[730px] box-border flex size-11 items-center justify-center rounded-full border-[3px] border-white bg-[#e3f0b4] text-leaf">
          <Check size={20} strokeWidth={3} />
        </span>
      </div>
    </div>
  );
}

function PageHead() {
  return (
    <>
      <span className="mx-auto block h-[7px] w-[70px] rounded-[4px] bg-[#14213d]" />
      <span className="mx-auto mt-1.5 mb-3 block h-[5px] w-11 rounded-[3px] bg-[#e3e8f0]" />
    </>
  );
}

function Caption({ left, width, children }: { left: number; width: number; children: string }) {
  return (
    <span
      className="absolute top-[262px] text-center text-[15px] leading-5 font-semibold text-[#3a4766]"
      style={{ left, width }}
    >
      {children}
    </span>
  );
}

function Dots({ left, top }: { left: number; top: number }) {
  return (
    <span className="absolute flex gap-2.5" style={{ left, top }}>
      {DOTS.map((c, i) => (
        <i key={c} className="df-pulse size-2.5 rounded-full" style={{ background: c, animationDelay: `${i * 0.2}s` }} />
      ))}
    </span>
  );
}
