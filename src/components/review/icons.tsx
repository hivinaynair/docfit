import type { ReactNode } from "react";

/** The design's own glyphs for Review, where they differ from the icon set. */
function Glyph({ size, strokeWidth = 2, children }: { size: number; strokeWidth?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** "!" inside the attention badges. */
export function AlertMark({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M12 7v6M12 16.5v.5" />
    </Glyph>
  );
}

export function CheckMark({ size = 14, strokeWidth = 2.2 }: { size?: number; strokeWidth?: number }) {
  return (
    <Glyph size={size} strokeWidth={strokeWidth}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Glyph>
  );
}

export function MinusMark({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M6 12h12" />
    </Glyph>
  );
}

export function PlusMark({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M12 5v14M5 12h14" />
    </Glyph>
  );
}

/** Ask AI spark: a white star with a small lime one. */
export function Spark({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size} strokeWidth={1.8}>
      <path stroke="var(--white)" d="M10 5l1.6 4.4L16 11l-4.4 1.6L10 17l-1.6-4.4L4 11l4.4-1.6z" />
      <path stroke="var(--lime)" d="M18.5 2.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </Glyph>
  );
}

const ALIGN_PATHS = {
  left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  right: "M4 6h16M10 10h10M4 14h16M10 18h10",
};

export function AlignMark({ align, size = 16 }: { align: keyof typeof ALIGN_PATHS; size?: number }) {
  return (
    <Glyph size={size}>
      <path d={ALIGN_PATHS[align]} />
    </Glyph>
  );
}

/** Export formats: a plain sheet (PDF), a sheet with lines (Word), a printer. */
export function FileMark({ size = 20, lines = false }: { size?: number; lines?: boolean }) {
  return (
    <Glyph size={size}>
      <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
      <path d="M14 3v5h5" />
      {lines && <path d="M9 13h6M9 17h4" />}
    </Glyph>
  );
}

export function PrinterMark({ size = 20 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2" />
      <path d="M6 14h12v7H6z" />
    </Glyph>
  );
}

export function DownloadMark({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M12 4v12" />
      <path d="M7 11l5 5 5-5" />
      <path d="M5 20h14" />
    </Glyph>
  );
}

/** The tick in the round "done" badge. */
export function DoneMark({ size = 22 }: { size?: number }) {
  return (
    <Glyph size={size} strokeWidth={2.2}>
      <path d="M5 12l5 5 9-10" />
    </Glyph>
  );
}
