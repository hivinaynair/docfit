import Image from "next/image";
import scenes from "./hero-flow.json";

/*
 * The hero's looping walk through Docfit, built from real screenshots
 * (Review at 1360×820, taken at 2×; positions below are in those 2720×1640 pixels).
 *
 * Each scene after the first is a crop of what changed since the one before,
 * stacked on top, so the picture always equals the real screen at that moment.
 * All of it is CSS animation generated from the timeline here; people who prefer
 * reduced motion get a still of the last step (a problem card, open).
 */

const T = 26; // seconds per loop
const W = 2720;
const H = 1640;
const FADE = 0.3;
/** When everything fades back to the first screen. */
const RESET = 25.2;

/** Pointer targets, in CSS pixels of the 1360×820 screen. */
const AT = {
  start: [1190, 735],
  drop: [690, 430],
  next: [1262, 777],
  looksGood: [1219, 777],
  drift: [1000, 560],
  flagged: [800, 272],
  fix: [1161, 485],
  rest: [1235, 650],
} as const;

const STAGES = [
  { label: "Upload your spreadsheet", from: 0, to: 4.5 },
  { label: "Add your Word template", from: 4.5, to: 9.2 },
  { label: "AI matches your columns", from: 9.2, to: 13.9 },
  { label: "Every page gets checked", from: 13.9, to: 17.2 },
  { label: "Fix problems with AI", from: 17.2, to: 25.5 },
];

const REVIEW_AT = 15.8;
const CARD_AT = 17.5;
const PRESS = [4.1, 8.7, 13.4, 19.25];
const FIXING_AT = 19.3;
const FIXED_AT = 20.6;

/* ---------- CSS generation ---------- */

type Point = [t: number, css: string];

const pct = (t: number) => `${+((Math.min(Math.max(t, 0), T) / T) * 100).toFixed(3)}%`;

function keyframes(name: string, points: Point[]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  if (sorted[0][0] > 0) sorted.unshift([0, sorted[0][1]]);
  if (sorted[sorted.length - 1][0] < T) sorted.push([T, sorted[sorted.length - 1][1]]);
  return `@keyframes ${name}{${sorted.map(([t, css]) => `${pct(t)}{${css}}`).join("")}}`;
}

const op = (v: number) => `opacity:${v}`;
/** Visible from `on` to `off` (fading over `fade` seconds each way). */
function shown(on: number, off: number = T + 1, fade = FADE): Point[] {
  const pts: Point[] = [[0, op(0)], [on, op(0)], [on + fade, op(1)]];
  if (off <= T) pts.push([off, op(1)], [off + fade, op(0)]);
  return pts;
}
const move = ([x, y]: readonly [number, number]) => `transform:translate(${((x / 1360) * 100).toFixed(2)}%,${((y / 820) * 100).toFixed(2)}%)`;

const rules: string[] = [];
const anim: string[] = [];
function animate(cls: string, points: Point[], extra = "") {
  rules.push(keyframes(`dfh-${cls}`, points));
  anim.push(`.dfh-${cls}{animation-name:dfh-${cls};${extra}}`);
}

// Scenes after the first stay once shown; the whole stack fades out together at the reset.
scenes.forEach((s, i) => i > 0 && animate(`s${i}`, shown(s.at)));
animate("stack", [[0, op(1)], [RESET, op(1)], [RESET + 0.5, op(0)]]);
animate("review", shown(REVIEW_AT));
animate("ring", shown(CARD_AT - 0.3, FIXED_AT - 0.1, 0.2));
animate("card", [
  [0, "opacity:0;transform:translateY(1.2%) scale(.98)"],
  [CARD_AT, "opacity:0;transform:translateY(1.2%) scale(.98)"],
  [CARD_AT + 0.35, "opacity:1;transform:none"],
  [FIXED_AT, "opacity:1;transform:none"],
  [FIXED_AT + 0.3, "opacity:0;transform:translateY(.6%) scale(.99)"],
]);
animate("fixing", shown(FIXING_AT, FIXED_AT, 0.05));
animate("fixed", shown(FIXED_AT - 0.05, T + 1, 0.15));
animate("shimmer", shown(FIXED_AT - 0.5, FIXED_AT + 0.35, 0.15));
animate("band", [[0, "transform:translateX(-100%)"], [FIXED_AT - 0.5, "transform:translateX(-100%)"], [FIXED_AT + 0.5, "transform:translateX(260%)"]], "animation-timing-function:ease-in");

animate("pointer", [[0, op(0)], [0.3, op(1)], [24.6, op(1)], [25.1, op(0)]]);
animate("path", [
  [0, move(AT.start)],
  [1.5, move(AT.drop)],
  [2.9, move(AT.drop)],
  [3.8, move(AT.next)],
  [4.5, move(AT.next)],
  [5.0, move(AT.start)],
  [6.1, move(AT.drop)],
  [7.4, move(AT.drop)],
  [8.3, move(AT.next)],
  [12.4, move(AT.next)],
  [13.0, move(AT.looksGood)],
  [14.0, move(AT.looksGood)],
  [15.9, move(AT.drift)],
  [16.2, move(AT.drift)],
  [17.1, move(AT.flagged)],
  [18.1, move(AT.flagged)],
  [19.0, move(AT.fix)],
  [20.9, move(AT.fix)],
  [21.8, move(AT.rest)],
  [T, move(AT.rest)],
]);
animate(
  "press",
  PRESS.flatMap((t): Point[] => [
    [t - 0.1, "transform:scale(1)"],
    [t, "transform:scale(.78)"],
    [t + 0.2, "transform:scale(1)"],
  ])
);
animate("chip1", [[0, "opacity:0;transform:scale(.9)"], [0.25, "opacity:1;transform:none"], [1.5, "opacity:1;transform:none"], [1.75, "opacity:0;transform:scale(.85)"]]);
animate("chip2", [[0, "opacity:0;transform:scale(.9)"], [4.85, "opacity:0;transform:scale(.9)"], [5.1, "opacity:1;transform:none"], [6.1, "opacity:1;transform:none"], [6.35, "opacity:0;transform:scale(.85)"]]);

STAGES.forEach((s, i) => {
  const on: Point[] =
    i === 0
      ? [[0, op(1)], [s.to - 0.15, op(1)], [s.to + 0.15, op(0)], [T - 0.65, op(0)], [T - 0.35, op(1)]]
      : [[0, op(0)], [s.from - 0.15, op(0)], [s.from + 0.15, op(1)], [s.to - 0.15, op(1)], [s.to + 0.15, op(0)]];
  animate(`stage${i}`, on);
  animate(`fill${i}`, [[0, "transform:scaleX(0)"], [s.from, "transform:scaleX(0)"], [s.to, "transform:scaleX(1)"], [s.to + 0.01, "transform:scaleX(0)"]], "animation-timing-function:linear");
});

const CSS = `
.dfh{container-type:inline-size}
.dfh-l{position:absolute;pointer-events:none}
.dfh-l img{display:block;width:100%;height:auto}
.dfh-stack,.dfh-review,.dfh-card,.dfh-stage${STAGES.length - 1}{opacity:1}
${scenes.map((_, i) => (i ? `.dfh-s${i}` : "")).filter(Boolean).join(",")},.dfh-ring,.dfh-fixing,.dfh-fixed,.dfh-shimmer,.dfh-pointer,.dfh-chip1,.dfh-chip2,${STAGES.slice(0, -1).map((_, i) => `.dfh-stage${i}`).join(",")}{opacity:0}
.dfh-fill${STAGES.length - 1}{transform:scaleX(1)}
${STAGES.slice(0, -1).map((_, i) => `.dfh-fill${i}`).join(",")}{transform:scaleX(0)}
.dfh-ring{border-radius:4px;background:rgb(255 233 163/.6);mix-blend-mode:multiply;outline:1.5px solid #e8b923;outline-offset:1px}
.dfh-shimmer{overflow:hidden}
.dfh-band{position:absolute;inset:0 auto 0 0;width:45%;background:linear-gradient(100deg,transparent,rgb(214 251 113/.55) 40%,rgb(36 87 232/.28) 60%,transparent);transform:translateX(-100%)}
.dfh-path{position:absolute;inset:0;will-change:transform}
.dfh-press{display:block;width:max(9px,1.6cqw);margin:-2px 0 0 -2px;transform-origin:2px 2px;filter:drop-shadow(0 1px 2px rgb(20 33 61/.35))}
.dfh-chip{position:absolute;left:1.3cqw;top:1.7cqw;display:flex;align-items:center;gap:.6cqw;padding:.55cqw .9cqw .55cqw .6cqw;border-radius:.7cqw;background:#fff;border:1px solid var(--border-strong);box-shadow:0 .8cqw 2cqw rgb(20 33 61/.18);font-size:max(6px,1.05cqw);line-height:1.3;font-weight:600;color:var(--text);white-space:nowrap}
.dfh-chip i{display:block;width:1.6cqw;height:1.9cqw;border-radius:.3cqw}
.dfh-fillbar{transform-origin:left}
@media (prefers-reduced-motion:no-preference){
.dfh-a{animation-duration:${T}s;animation-iteration-count:infinite;animation-timing-function:ease-in-out;animation-fill-mode:both}
${rules.join("\n")}
${anim.join("\n")}
}`;

/* ---------- Markup ---------- */

function Layer({ src, x, y, w, h, cls }: { src: string; x: number; y: number; w: number; h: number; cls?: string }) {
  const share = w / W;
  return (
    <div className={`dfh-l ${cls ? `dfh-a dfh-${cls}` : ""}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${share * 100}%` }}>
      <Image
        src={src}
        alt=""
        width={w}
        height={h}
        sizes={`(min-width: 1160px) ${Math.ceil(1080 * share)}px, ${Math.ceil(share * 100)}vw`}
        quality={85}
      />
    </div>
  );
}

const box = (x: number, y: number, w: number, h: number) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` });

function FileChip({ n, name, color }: { n: number; name: string; color: string }) {
  return (
    <div className={`dfh-chip dfh-a dfh-chip${n}`}>
      <i style={{ background: color }} />
      {name}
    </div>
  );
}

/** The animated screen. Goes inside the hero's frame. */
export function HeroDemo() {
  const [first, ...rest] = scenes;
  return (
    <div
      role="img"
      aria-label="A walk through Docfit: a class list spreadsheet is uploaded (40 rows), then a Word hall ticket template (11 places to fill). AI matches the columns and fills a sample page, Docfit prepares and checks all 40 hall tickets, and an exam centre address that is too long gets fixed with AI."
      className="dfh relative"
    >
      <style>{CSS}</style>
      {/* In flow: gives the frame its height. */}
      <Image src={first.src} alt="" width={W} height={H} sizes="(min-width: 1160px) 1080px, 100vw" quality={85} preload className="block h-auto w-full" />
      <div className="dfh-l dfh-a dfh-stack inset-0">
        {rest.map((s, i) => (
          <Layer key={s.src} {...s} cls={`s${i + 1}`} />
        ))}
        <div className="dfh-l dfh-a dfh-review inset-0">
          <Layer src="/landing/flow/review.png" x={0} y={0} w={W} h={H} />
          {/* The flagged address while pointed at. */}
          <div className="dfh-l dfh-a dfh-ring" style={box(1170, 510, 906, 60)} />
          <Layer cls="fixed" src="/landing/flow/review-page.png" x={1160} y={480} w={960} h={760} />
          <Layer cls="fixed" src="/landing/flow/review-count.png" x={1200} y={360} w={840} h={80} />
          <Layer cls="fixed" src="/landing/flow/review-thumb.png" x={120} y={720} w={360} h={320} />
          <div className="dfh-l dfh-a dfh-shimmer" style={box(1160, 480, 960, 760)}>
            <div className="dfh-band dfh-a" />
          </div>
          <Layer cls="card" src="/landing/flow/review-card.png" x={2048} y={576} w={640} h={732} />
          <Layer cls="fixing" src="/landing/flow/review-fixing.png" x={2104} y={908} w={528} h={134} />
        </div>
      </div>

      <div className="dfh-l dfh-a dfh-pointer inset-0">
        <div className="dfh-path dfh-a">
          <svg viewBox="0 0 20 24" aria-hidden className="dfh-press dfh-a">
            <path d="M2 2v18.5l5-4.6 3.3 7.4 3.3-1.5-3.2-7.2H17L2 2Z" fill="#14213d" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          <FileChip n={1} name="Class10_Students.xlsx" color="#1f9d55" />
          <FileChip n={2} name="Hall_ticket_template.docx" color="#2457e8" />
        </div>
      </div>
    </div>
  );
}

function Stage({ n, label, lit = false }: { n: number; label: string; lit?: boolean }) {
  return (
    <div className={`flex items-start gap-2 px-3 pt-3 pb-3.5 text-[13px] leading-[18px] font-semibold ${lit ? "text-text" : "text-text-muted"}`}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] ${lit ? "bg-cobalt text-white" : "bg-cloud text-text-2"}`}>{n}</span>
      <span className="pt-[3px]">{label}</span>
    </div>
  );
}

/** The five stages, lit in time with the demo above. */
export function HeroStages() {
  return (
    <>
      {/* Phones: just the current stage. */}
      <div aria-hidden className="relative mt-5 h-7 w-full sm:hidden">
        {STAGES.map((s, i) => (
          <div key={s.label} className={`dfh-a dfh-stage${i} absolute inset-0 flex items-center justify-center gap-2 text-[14px] font-semibold text-text`}>
            <span className="flex size-6 items-center justify-center rounded-full bg-cobalt text-[12px] text-white">{i + 1}</span>
            {s.label}
          </div>
        ))}
      </div>
      <ol aria-label="How it works" className="mt-6 hidden w-full list-none grid-cols-5 gap-3 p-0 text-left sm:grid">
        {STAGES.map((s, i) => (
          <li key={s.label} className="relative overflow-hidden rounded-[12px] border border-border bg-white/70">
            <Stage n={i + 1} label={s.label} />
            {/* Lit while this stage plays. */}
            <div aria-hidden className={`dfh-a dfh-stage${i} absolute inset-0 rounded-[12px] bg-white ring-[1.5px] ring-cobalt ring-inset`}>
              <Stage n={i + 1} label={s.label} lit />
            </div>
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-[3px]">
              <div className={`dfh-fillbar dfh-a dfh-fill${i} h-full bg-cobalt`} />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
