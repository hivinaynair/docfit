"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "cn";
import { PdfThumb } from "@/components/document/pdf-page";
import type { PageRef } from "@/lib/project/derive";
import type { FilledDocument } from "@/lib/project/types";

/** Pages list on the left of Review (ReviewScreen board). */
export function PagesSidebar({
  pages,
  documents,
  current,
  flagged,
  nameBold,
  pdfUrls,
  onGo,
}: {
  pages: PageRef[];
  documents: FilledDocument[];
  current: number;
  /** Document ids with open issues. */
  flagged: Set<string>;
  nameBold: boolean;
  /** Rendered PDFs by document id; without them the pages are drawn from the mock. */
  pdfUrls?: Record<string, string>;
  onGo: (page: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [miss, setMiss] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // Thumbnails have a fixed height, so the offset is exact even while off-screen ones are skipped.
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-page="${current}"]`);
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight - 48) {
      list.scrollTo({ top: Math.max(0, top - 8) });
    }
  }, [current]);

  const go = () => {
    const q = query.trim();
    if (!q) return;
    const n = parseInt(q, 10);
    let target = -1;
    if (/^\d+$/.test(q)) target = n >= 1 && n <= pages.length ? n - 1 : -1;
    else {
      const lower = q.toLowerCase();
      target = pages.findIndex((p) =>
        Object.values(documents[p.docIndex].values).some((v) => v.toLowerCase().includes(lower))
      );
    }
    setMiss(target < 0);
    if (target >= 0) onGo(target);
  };

  return (
    <aside
      aria-label="Pages"
      className="box-border flex min-h-0 w-[234px] shrink-0 flex-col gap-3 border-t border-r border-border bg-white px-4 pt-4"
    >
      <div className="flex items-baseline justify-between">
        <strong className="text-[14px] leading-5 font-semibold">Pages</strong>
        <span className="text-[13px] leading-[18px] text-text-2">{`${pages.length} total`}</span>
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        className="flex flex-col gap-1"
      >
        <label
          className={cn(
            "box-border flex h-[38px] items-center gap-2 rounded-md border bg-white px-3 text-text-muted focus-within:border-cobalt focus-within:outline-2 focus-within:outline-cobalt",
            miss ? "border-issue" : "border-border-input"
          )}
        >
          <Search size={15} strokeWidth={2} aria-hidden />
          <input
            type="search"
            aria-label="Go to page"
            placeholder="Go to page"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMiss(false);
            }}
            className="h-full min-w-0 flex-1 border-none bg-transparent text-[14px] text-text outline-none"
          />
        </label>
        {miss && (
          <span role="alert" className="text-[12px] leading-4 text-issue">
            No page or student matches “{query}”.
          </span>
        )}
      </form>
      <div className="relative -mx-4 min-h-0 flex-1">
        <ol
          ref={listRef}
          className="df-scroll absolute inset-0 m-0 box-border flex list-none flex-col overflow-x-hidden overflow-y-auto pt-0 pr-0 pb-10 pl-3"
        >
          {pages.map((p, i) => (
            <li
              key={`${p.documentId}-${p.pageInDoc}`}
              data-page={i}
              // content-visibility:auto clips painting to this box: the padding (4 + 8 = the 12px
              // between thumbnails) keeps the selection ring inside it.
              className="shrink-0 pt-1 pb-2 [contain-intrinsic-size:auto_259px] [content-visibility:auto]"
            >
              <Thumb
                n={i + 1}
                doc={documents[p.docIndex]}
                pageInDoc={p.pageInDoc}
                selected={i === current}
                flag={flagged.has(p.documentId)}
                nameBold={nameBold || !!documents[p.docIndex].styles.name?.bold}
                pdfUrl={pdfUrls?.[p.documentId]}
                onGo={() => onGo(i)}
              />
            </li>
          ))}
        </ol>
        <div
          aria-hidden
          className="pointer-events-none absolute right-2 bottom-0 left-0 h-14"
          style={{ background: "linear-gradient(rgba(255,255,255,0), var(--white))" }}
        />
      </div>
    </aside>
  );
}

/** A page thumbnail: 174×247, with a 1px ring (2px cobalt when it is the current page). */
const THUMB = "relative box-border h-[247px] w-[174px] shrink-0 overflow-hidden rounded-xs bg-white";
const RING_ON = "0 0 0 2px var(--cobalt)";
const RING_OFF = "0 0 0 1px var(--border)";

/** Amber dot in the thumbnail's corner: this page has something to look at. */
function FlagDot() {
  return <span aria-hidden className="absolute top-1 right-1 z-[2] size-[9px] rounded-full bg-[#F4B740]" />;
}

const Thumb = memo(function Thumb({
  n,
  doc,
  pageInDoc,
  selected,
  flag,
  nameBold,
  pdfUrl,
  onGo,
}: {
  n: number;
  doc: FilledDocument;
  pageInDoc: number;
  selected: boolean;
  flag: boolean;
  nameBold: boolean;
  pdfUrl?: string;
  onGo: () => void;
}) {
  const v = doc.values;
  const name = Object.values(v).find((x) => x.trim()) ?? "";
  return (
    <button
      type="button"
      onClick={onGo}
      aria-current={selected ? "page" : undefined}
      aria-label={`Page ${n}: ${v.name || name || "no name"}${pageInDoc ? " (continued)" : ""}${flag ? ", needs a look" : ""}`}
      className="flex cursor-pointer items-start gap-2 border-none bg-transparent p-0 text-left"
    >
      <span className="w-6 shrink-0 text-center text-[12px] leading-4 font-medium text-text-2">{n}</span>
      {pdfUrl ? (
        <span className={cn(THUMB, "block")} style={{ boxShadow: selected ? RING_ON : RING_OFF }}>
          <PdfThumb url={pdfUrl} pageIndex={pageInDoc} label="" />
          {flag && <FlagDot />}
        </span>
      ) : (
      <span
        className={cn(THUMB, "flex flex-col gap-1 px-2.5 py-3 text-[6px] leading-2 text-navy")}
        style={{ boxShadow: selected ? RING_ON : RING_OFF }}
      >
        {flag && <FlagDot />}
        {pageInDoc === 0 ? (
          <>
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-navy" />
              <b className="text-[7px]">Sunrise Public School</b>
            </span>
            <span className="bg-cobalt-subtle px-[3px] py-px text-center text-[5px] leading-[7px] font-bold">
              HALL TICKET · TERM 2
            </span>
            <span className="grid grid-cols-2 gap-x-1 gap-y-0.5">
              <span className="text-text-2">Student</span>
              <b className="truncate" style={{ fontWeight: nameBold ? 700 : 400 }}>
                {v.name}
              </b>
              <span className="text-text-2">Roll no.</span>
              <b>{v.roll}</b>
              <span className="text-text-2">Seat no.</span>
              <b>{v.seat}</b>
            </span>
            <span className="mt-[3px] grid gap-0.5">
              {[0, 1, 2, 3].map((k) => (
                <span key={k} className="h-1 bg-border" />
              ))}
            </span>
          </>
        ) : (
          <>
            <span className="text-text-muted">Sunrise Public School · continued</span>
            <span className="mt-1 grid gap-0.5">
              {[0, 1, 2].map((k) => (
                <span key={k} className="h-1 bg-border" />
              ))}
            </span>
          </>
        )}
        <span className="mt-auto flex justify-between text-text-2">
          <span className="w-6 border-t border-text-disabled pt-px">Teacher</span>
          <span className="w-6 border-t border-text-disabled pt-px">Principal</span>
        </span>
      </span>
      )}
    </button>
  );
});

