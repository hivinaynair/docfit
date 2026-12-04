import Image from "next/image";
import s from "./hero-demo.module.css";

/** Size of the base screenshot (Review at 1360×820, taken at 2×). Layers are placed in its pixels. */
const W = 2720;
const H = 1640;
const FRAME_SIZES = "(min-width: 1160px) 1080px, 100vw";

/** A crop of a real screenshot, placed where it was cut from. */
function Layer({ src, x, y, w, h, className }: { src: string; x: number; y: number; w: number; h: number; className: string }) {
  const share = w / W;
  return (
    <div className={`${s.layer} ${className}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${share * 100}%` }}>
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

/**
 * The Review screen, playing out one fix: the pointer moves to a flagged
 * address, its card opens, "Fix with AI" shortens it, and the page and the
 * count update. CSS only; a still of the open card without motion.
 */
export function HeroDemo() {
  return (
    <div
      role="img"
      aria-label="Docfit's Review screen: 40 hall tickets. An exam centre address is flagged as too long for its space; Fix with AI shortens it so it fits, and the count of things to check goes from 45 to 44."
      className="relative"
    >
      <Image src="/landing/demo-base.png" alt="" width={W} height={H} sizes={FRAME_SIZES} quality={85} preload className="block h-auto w-full" />

      {/* The flagged address, as it looks while pointed at. */}
      <div className={`${s.layer} ${s.ring}`} style={{ left: "43.01%", top: "31.1%", width: "33.31%", height: "3.66%" }} />

      <Layer className={s.after} src="/landing/demo-page.png" x={1160} y={480} w={960} h={760} />
      <Layer className={s.after} src="/landing/demo-count.png" x={1200} y={360} w={840} h={80} />
      <Layer className={s.after} src="/landing/demo-thumb.png" x={120} y={720} w={360} h={320} />

      <Layer className={s.card} src="/landing/demo-card.png" x={2048} y={576} w={640} h={732} />
      <Layer className={s.fixing} src="/landing/demo-fixing.png" x={2104} y={908} w={528} h={134} />

      <div className={`${s.layer} ${s.cursor}`}>
        <svg viewBox="0 0 20 24" aria-hidden>
          <path d="M2 2v18.5l5-4.6 3.3 7.4 3.3-1.5-3.2-7.2H17L2 2Z" fill="#14213d" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
