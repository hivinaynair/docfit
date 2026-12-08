/* Upload illustrations and line icons, copied from the Add spreadsheet / Add template boards. */

import type { ReactNode } from "react";

/** A line icon on the boards' 24px grid: round caps and joins, coloured by the text colour. */
export function LineIcon({
  size,
  strokeWidth,
  className,
  children,
}: {
  size: number;
  strokeWidth: number;
  className?: string;
  children: ReactNode;
}) {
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
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

const PAGE = "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z";

/** The page in the file tile. */
export function FileIcon() {
  return (
    <LineIcon size={20} strokeWidth={1.7}>
      <path d={PAGE} />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </LineIcon>
  );
}

/** "Replace file". */
export function ReplaceIcon() {
  return (
    <LineIcon size={15} strokeWidth={1.8}>
      <path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4" />
    </LineIcon>
  );
}

/** "Choose spreadsheet" / "Choose template". */
export function FolderIcon() {
  return (
    <LineIcon size={16} strokeWidth={1.8}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </LineIcon>
  );
}

/** "No file handy?" */
export function FlaskIcon() {
  return (
    <LineIcon size={18} strokeWidth={1.7}>
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" />
    </LineIcon>
  );
}

/** The privacy line under the drop card. */
export function ShieldIcon({ className }: { className?: string }) {
  return (
    <LineIcon size={14} strokeWidth={1.8} className={className}>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </LineIcon>
  );
}

/** The 32px icons in the circle on the "file can't be used" boards. */
export const PROBLEM_ICONS = {
  /** A page with a cross: the file could not be read. */
  file: (
    <LineIcon size={32} strokeWidth={1.6}>
      <path d={PAGE} />
      <path d="M14 3v5h5M10 12.5l4 4M14 12.5l-4 4" />
    </LineIcon>
  ),
  /** A page of text: a document where a spreadsheet was expected, or the other way round. */
  doc: (
    <LineIcon size={32} strokeWidth={1.6}>
      <path d={PAGE} />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </LineIcon>
  ),
  /** A scanned page: a picture with no real text in it. */
  scan: (
    <LineIcon size={32} strokeWidth={1.6}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M8 10h8M8 14h5" />
    </LineIcon>
  ),
  lock: (
    <LineIcon size={32} strokeWidth={1.6}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </LineIcon>
  ),
  info: (
    <LineIcon size={32} strokeWidth={1.6}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" />
    </LineIcon>
  ),
};

export function SpreadsheetIllustration() {
  return (
    <svg width="110" height="87" viewBox="0 0 132 104" fill="none" aria-hidden>
      <rect x="10" y="14" width="76" height="76" rx="10" transform="rotate(-8 48 52)" fill="#e9eef6" />
      <rect x="24" y="8" width="82" height="76" rx="10" fill="#fff" stroke="#e6ebf2" strokeWidth="1.5" />
      <rect x="34" y="20" width="18" height="6" rx="3" fill="#14213d" />
      <rect x="57" y="20" width="18" height="6" rx="3" fill="#14213d" />
      <rect x="80" y="20" width="16" height="6" rx="3" fill="#14213d" />
      <g fill="#e6ebf2">
        <rect x="34" y="34" width="18" height="5" rx="2.5" />
        <rect x="57" y="34" width="18" height="5" rx="2.5" />
        <rect x="80" y="34" width="16" height="5" rx="2.5" />
        <rect x="34" y="45" width="18" height="5" rx="2.5" />
        <rect x="57" y="45" width="18" height="5" rx="2.5" />
        <rect x="80" y="45" width="16" height="5" rx="2.5" />
        <rect x="34" y="56" width="18" height="5" rx="2.5" />
        <rect x="57" y="56" width="18" height="5" rx="2.5" />
      </g>
      <circle cx="98" cy="74" r="17" fill="#f3fcd9" stroke="#fff" strokeWidth="3" />
      <path d="M98 81V67M91.5 73.5L98 67l6.5 6.5" stroke="#5e8f12" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TemplateIllustration() {
  return (
    <svg width="110" height="87" viewBox="0 0 132 104" fill="none" aria-hidden>
      <rect x="22" y="14" width="62" height="76" rx="10" transform="rotate(-8 53 52)" fill="#e9eef6" />
      <rect x="36" y="6" width="62" height="80" rx="10" fill="#fff" stroke="#e6ebf2" strokeWidth="1.5" />
      <rect x="48" y="18" width="38" height="5" rx="2.5" fill="#14213d" />
      <rect x="58" y="28" width="18" height="3.5" rx="1.75" fill="#e6ebf2" />
      <g stroke="#c9d3e1" strokeWidth="1.2" strokeDasharray="3 2.5">
        <rect x="46" y="38" width="42" height="9" rx="3" />
        <rect x="46" y="51" width="42" height="9" rx="3" />
        <rect x="46" y="64" width="42" height="9" rx="3" />
      </g>
      <circle cx="92" cy="76" r="17" fill="#f3fcd9" stroke="#fff" strokeWidth="3" />
      <path d="M92 83V69M85.5 75.5L92 69l6.5 6.5" stroke="#5e8f12" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
