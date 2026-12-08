"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, CloudAlert, History, LoaderCircle, Redo2, Sparkles, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { HallTicket, PAGE_H, PAGE_W, ScaledPage } from "@/components/document/hall-ticket";
import { A4_ASPECT } from "@/components/document/pdf-page";
import { FailureCard } from "@/components/match/match-failed";
import { AiPanel } from "@/components/review/ai-panel";
import { EditToolbar } from "@/components/review/edit-toolbar";
import { ExportDialog } from "@/components/review/export-dialog";
import { IssueCard } from "@/components/review/issue-card";
import { PagesSidebar } from "@/components/review/pages-sidebar";
import { PdfReviewPage, type PageIssue } from "@/components/review/pdf-review-page";
import { NotifyButton } from "@/components/review/notify-button";
import { ReviewPreparing } from "@/components/review/preparing";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { Button, IconButton } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { buildPages, docStyles, firstPageOf, openIssuesOf } from "@/lib/project/derive";
import type { ReviewData } from "@/lib/project/store";

/** Vertical centre of each value row on the page (page px at 540 wide). */
const PLACE_Y: Record<string, number> = {
  name: 136,
  hallTicket: 158,
  roll: 158,
  std: 180,
  seat: 180,
  div: 202,
  dob: 202,
  centre: 224,
  teacher: 690,
};

export function ReviewStep({ autoStart = true }: { autoStart?: boolean }) {
  const review = useProject((s) => s.review);
  const canPrepare = useProject((s) => s.match.status === "review" && s.spreadsheet.status === "ready");
  const a = useActions();
  const nav = useProjectNav();
  const ready = review.status === "ready";

  useEffect(() => {
    if (autoStart && review.status === "idle" && canPrepare) a.startPreparing();
  }, [autoStart, review.status, canPrepare, a]);

  return (
    <AppFrame>
      <AppHeader step="review" steps={!ready} />
      {review.status === "ready" ? (
        <ReviewWorkspace review={review} />
      ) : (
        <PageScroll>
          {review.status === "failed" ? (
            <FailureCard
              title="We couldn't finish your documents"
              body="Your files and matches are kept. Try again, or go back to Match to check them."
              primary="Try again"
              secondary="Back to Match"
              onPrimary={a.startPreparing}
              onSecondary={() => {
                a.cancelPreparing();
                nav.goTo("match");
              }}
            />
          ) : (
            <ReviewPreparing
              ready={review.status === "preparing" ? review.ready : 0}
              total={review.status === "preparing" ? review.total : 0}
              notify={<NotifyButton />}
              onCancel={() => {
                a.cancelPreparing();
                nav.goTo("match");
              }}
            />
          )}
        </PageScroll>
      )}
      {ready && (
        <AppFooter
          start={<HistoryTools />}
          extra={<SaveDraftButton />}
          onPrevious={() => nav.goTo("match")}
          primaryLabel="Export"
          onPrimary={a.openExport}
        />
      )}
      <ExportFlow />
      <ProjectToast className={ready ? "bottom-[176px]" : undefined} />
    </AppFrame>
  );
}

function HistoryTools() {
  const a = useActions();
  const canUndo = useProject((s) => s.history.past.length > 0);
  const canRedo = useProject((s) => s.history.future.length > 0);
  const changes = useProject((s) => s.history.past.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) a.redo();
        else a.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [a]);

  return (
    <div className="flex flex-1 items-center gap-1">
      <IconButton aria-label="Undo" className="size-9" disabled={!canUndo} onClick={a.undo}>
        <Undo2 size={18} strokeWidth={1.8} aria-hidden />
      </IconButton>
      <IconButton aria-label="Redo" className="size-9" disabled={!canRedo} onClick={a.redo}>
        <Redo2 size={18} strokeWidth={1.8} aria-hidden />
      </IconButton>
      <Popover>
        <PopoverTrigger asChild>
          <IconButton aria-label="Your changes" className="size-9">
            <History size={18} strokeWidth={1.8} aria-hidden />
          </IconButton>
        </PopoverTrigger>
        <PopoverContent align="start" side="top" className="w-[260px] p-4 text-[14px] leading-5 text-text-2">
          <strong className="text-text">Your changes</strong>
          {changes === 0
            ? "No changes yet."
            : `${changes} ${changes === 1 ? "change" : "changes"} since your documents were made. Use Undo to take one back.`}
        </PopoverContent>
      </Popover>
      <SaveStatus />
    </div>
  );
}

/** Saves any edits still on their way, then goes back to the project list. */
function SaveDraftButton() {
  const a = useActions();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        if (await a.saveDraft()) router.push("/projects?saved=draft");
        else setBusy(false);
      }}
    >
      {busy ? "Saving…" : "Save as draft"}
    </Button>
  );
}

/** Replaces "Save as draft": every change is saved as you go. */
function SaveStatus() {
  const { saving, failed } = useProject((s) => s.sync);
  // Saving happens on its own; say so only while it's under way or when it failed.
  const state = failed ? ([CloudAlert, "Couldn't save", "text-issue"] as const) : saving > 0 ? ([LoaderCircle, "Saving…", "text-text-2"] as const) : null;
  return (
    <span role="status" aria-live="polite" className={`ml-2 flex items-center gap-1.5 text-[13px] leading-5 font-medium ${state?.[2] ?? ""}`}>
      {state && (
        <>
          {(() => {
            const Icon = state[0];
            return <Icon size={16} strokeWidth={1.8} aria-hidden className={!failed ? "animate-spin" : undefined} />;
          })()}
          {state[1]}
        </>
      )}
    </span>
  );
}

function ExportFlow() {
  const a = useActions();
  const slot = useProject((s) => s.exportFlow);
  const count = useProject((s) => (s.review.status === "ready" ? s.review.documents.length : 0));
  const sheet = useProject((s) => s.spreadsheet);
  return (
    <ExportDialog
      slot={slot}
      documentCount={count}
      columns={sheet.status === "ready" ? sheet.data.columns : []}
      sampleRow={sheet.status === "ready" ? sheet.data.rows[0] : undefined}
      onChange={a.setExport}
      onStart={a.startExport}
      onAgain={a.exportAgain}
      onClose={a.closeExport}
    />
  );
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Height of the tallest issue card ("Fix all N with AI"), to keep it on screen. */
const CARD_H = 330;
const CARD_W = 280;
/** Space between pages. */
const GAP = 24;
/** Pages this far outside the view are drawn ahead of time; the rest are blank until near. */
const NEAR = "1400px 0px";
/** Pointing at a highlight this long opens its card (so passing over one doesn't). */
const HOVER_MS = 150;

function ReviewWorkspace({ review }: { review: { status: "ready" } & ReviewData }) {
  const { saving, failed } = useProject((s) => s.sync);
  const a = useActions();
  const ui = useProject((s) => s.reviewUi);
  const template = useProject((s) => s.template);
  const hasPast = useProject((s) => s.history.past.length > 0);
  const places = template.status === "ready" ? template.data.places : [];

  const pages = useMemo(() => buildPages(review.documents), [review.documents]);
  const open = useMemo(() => openIssuesOf(review.issues, review.dismissed), [review.issues, review.dismissed]);
  const flagged = useMemo(() => new Set(open.map((i) => i.documentId)), [open]);
  const issuesByDoc = useMemo(() => {
    const m = new Map<string, PageIssue[]>();
    for (const i of open) m.set(i.documentId, [...(m.get(i.documentId) ?? []), { id: i.id, placeId: i.placeId }]);
    return m;
  }, [open]);

  const issueIndex = open.findIndex((i) => i.id === ui.activeIssueId);
  const issue = issueIndex >= 0 ? open[issueIndex] : null;
  // Issues show on the first page of their document.
  const issuePage = issue ? firstPageOf(pages, issue.documentId) : -1;
  const issueDoc = issue ? review.documents.find((d) => d.id === issue.documentId) : undefined;
  const editing = ui.editing;

  const scale = ui.zoom / 80;
  const pageW = PAGE_W * scale;
  const [scrollRef, { width: viewW, height: viewH }] = useSize<HTMLDivElement>();
  // Page shape, from the first page that loads (every document comes from the same template).
  const [aspect, setAspect] = useState(A4_ASPECT);
  const slotH = (pageIndex: number) => {
    const d = review.documents[pages[pageIndex]?.docIndex ?? 0];
    return d && review.pdfUrls?.[d.id] ? pageW * aspect : PAGE_H * scale;
  };
  // Where the active issue was found on its page (null: not found, so no highlight).
  const [anchor, setAnchor] = useState<{ issueId: string; y: number | null } | null>(null);
  const onAnchor = useCallback((y: number | null) => setAnchor(issue ? { issueId: issue.id, y } : null), [issue]);

  // Issue card: next to the issue's row, right of the page (over the page when there's no room, below the row).
  const anchorY = anchor && issue && anchor.issueId === issue.id ? anchor.y : null;
  const rowY = issue ? (issueDoc && review.pdfUrls?.[issueDoc.id] ? (anchorY ?? 60 * scale) : (PLACE_Y[issue.placeId] ?? 200) * scale) : 0;
  const idealLeft = pageW + 16;
  const maxLeft = viewW ? viewW - 12 - CARD_W - Math.max(0, (viewW - pageW) / 2) : idealLeft;
  const cardLeft = Math.min(idealLeft, maxLeft);
  const beside = cardLeft >= idealLeft;
  const placedTop = beside ? Math.max(0, rowY - 28) : rowY + 22;
  const showCard = !!issue && ui.issueCard && !editing;
  // A card opened by pointing moves up when it would run under the bottom of the view.
  const cardRef = useRef<HTMLDivElement>(null);
  const pointed = useRef(false);
  const [lifted, setLifted] = useState<{ issueId: string; top: number } | null>(null);
  const cardTop = lifted && issue && lifted.issueId === issue.id ? lifted.top : placedTop;
  const arrowTop = Math.max(14, Math.min(CARD_H - 40, rowY - cardTop - 6));
  useLayoutEffect(() => {
    if (!showCard || !issue || !pointed.current) return;
    if (anchorY === null && issueDoc && review.pdfUrls?.[issueDoc.id]) return; // still finding it on the page
    pointed.current = false;
    const card = cardRef.current?.getBoundingClientRect();
    const view = scrollRef.current?.getBoundingClientRect();
    if (!card || !view) return;
    // The visible band, in the page's coordinates; the bottom stays clear of the page/zoom pill.
    const pageTop = card.top - placedTop;
    const minTop = view.top + 8 - pageTop;
    const maxTop = view.bottom - 100 - card.height - pageTop;
    if (placedTop <= maxTop) return;
    const above = rowY - 22 - card.height;
    const top = beside
      ? Math.max(minTop, rowY - card.height + 24, maxTop)
      : above >= minTop
        ? above
        : Math.max(minTop, maxTop);
    setLifted({ issueId: issue.id, top });
  }, [showCard, issue, placedTop, rowY, beside, scrollRef, anchorY, issueDoc, review.pdfUrls]);

  /* ---- pages near the view get drawn ---- */
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set([0, 1, 2]));
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) =>
        setNear((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const i = Number((e.target as HTMLElement).dataset.pageSlot);
            if (e.isIntersecting) next.add(i);
            else next.delete(i);
          }
          return next;
        }),
      { root, rootMargin: NEAR }
    );
    slots.current.slice(0, pages.length).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [pages.length, scrollRef]);

  /* ---- the current page follows the scroll; going to a page scrolls to it ---- */
  // Set when the page or issue changed because of scrolling or pointing, so the view stays put.
  const quiet = useRef(false);
  const pageNow = useRef(ui.page);
  useEffect(() => {
    pageNow.current = ui.page;
  }, [ui.page]);

  const onScroll = useRef(0);
  const handleScroll = () => {
    if (onScroll.current) return;
    onScroll.current = requestAnimationFrame(() => {
      onScroll.current = 0;
      const root = scrollRef.current;
      if (!root) return;
      const line = root.scrollTop + Math.min(root.clientHeight * 0.4, 320);
      let p = 0;
      for (let i = 0; i < pages.length; i++) {
        const el = slots.current[i];
        if (el && el.offsetTop <= line) p = i;
        else break;
      }
      if (p !== pageNow.current) {
        quiet.current = true;
        a.seePage(p);
      }
    });
  };
  useEffect(() => () => cancelAnimationFrame(onScroll.current), []);

  const measured = viewH > 0;
  const reveal = useRef(false);
  useEffect(() => {
    if (!measured) return;
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    const root = scrollRef.current;
    const el = slots.current[ui.page];
    if (!root || !el) return;
    root.scrollTo({ top: Math.max(0, el.offsetTop - 12) });
    reveal.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.page, ui.activeIssueId, ui.zoom, measured]);

  // Once the issue's place on the page is known, scroll just enough to show the whole card.
  useEffect(() => {
    if (!reveal.current || !showCard || issuePage !== ui.page) return;
    const root = scrollRef.current;
    const el = slots.current[issuePage];
    if (!root || !el) return;
    if (anchorY === null && issueDoc && review.pdfUrls?.[issueDoc.id]) return; // still finding it
    reveal.current = false;
    const bottom = el.offsetTop + cardTop + CARD_H;
    const visible = root.scrollTop + root.clientHeight - 110; // clear of the page/zoom pill
    if (bottom > visible) root.scrollTo({ top: root.scrollTop + bottom - visible });
  }, [anchorY, showCard, issuePage, ui.page, cardTop, scrollRef, issueDoc, review.pdfUrls]);

  /* ---- pointing at a highlight opens its card ---- */
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const showIssue = (id: string) => {
    const target = open.find((i) => i.id === id);
    if (!target || ui.editing) return;
    if (id !== ui.activeIssueId || firstPageOf(pages, target.documentId) !== ui.page) quiet.current = true;
    pointed.current = true;
    setLifted(null);
    a.openIssue(id);
  };
  const onIssueHover = (id: string | null) => {
    clearTimeout(hoverTimer.current);
    if (id && (id !== ui.activeIssueId || !ui.issueCard)) hoverTimer.current = setTimeout(() => showIssue(id), HOVER_MS);
  };

  const sameType = issue ? open.filter((i) => i.type === issue.type).length : 0;
  const duplicatePages =
    issue?.type === "duplicate"
      ? review.documents
          .filter((d) => {
            const own = issueDoc?.values[issue.placeId];
            return !!own && d.values[issue.placeId] === own;
          })
          .map((d) => firstPageOf(pages, d.id) + 1)
      : undefined;

  return (
    <div className="flex min-h-0 flex-1">
      <PagesSidebar
        pages={pages}
        documents={review.documents}
        current={ui.page}
        flagged={flagged}
        nameBold={!!review.globalStyles.name?.bold}
        pdfUrls={review.pdfUrls}
        onGo={a.goToPage}
      />
      <main className="df-dots relative flex min-w-0 flex-1 flex-col overflow-hidden" aria-label="Document preview">
        <div className="flex shrink-0 justify-center px-6 pt-3 pb-3">
          {open.length === 0 ? (
            <div
              role="status"
              className="df-issuebar box-border w-[520px] max-w-full px-3 py-2.5"
              style={{ background: "linear-gradient(90deg, var(--cobalt-subtle), var(--lime-tint))" }}
            >
              <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-leaf text-white">
                <Check size={14} strokeWidth={3} />
              </span>
              <strong className="flex-1 text-[14px] leading-5 font-semibold">
                All {review.documents.length} documents look good. Ready to export.
              </strong>
            </div>
          ) : (
            <div
              role="status"
              className="box-border flex w-[540px] max-w-full items-center gap-3.5 rounded-xl border border-[#FBEBB5] bg-white px-3.5 py-3 shadow-xs"
            >
              <span
                aria-hidden
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-attention text-[16px] font-bold text-navy"
              >
                !
              </span>
              <strong className="min-w-0 flex-1 truncate text-[16px] leading-6 font-bold text-navy">
                {open.length} {open.length === 1 ? "thing needs" : "things need"} your attention
              </strong>
              <span className="flex items-center gap-3 text-[14px] text-text">
                <IconButton
                  aria-label="Previous issue"
                  className="border border-border-strong bg-white"
                  onClick={() => a.goToIssue(-1)}
                >
                  <ChevronLeft size={18} strokeWidth={2} aria-hidden />
                </IconButton>
                <span className="min-w-[44px] text-center tabular-nums">
                  {issueIndex >= 0 ? issueIndex + 1 : "–"} of {open.length}
                </span>
                <IconButton
                  aria-label="Next issue"
                  className="border border-border-strong bg-white"
                  onClick={() => a.goToIssue(1)}
                >
                  <ChevronRight size={18} strokeWidth={2} aria-hidden />
                </IconButton>
              </span>
            </div>
          )}
        </div>
        <div ref={scrollRef} onScroll={handleScroll} className="df-scroll relative min-h-0 flex-1 overflow-auto px-6">
          <div className="relative mx-auto flex flex-col pb-[120px]" style={{ width: pageW, gap: GAP }}>
            {pages.map((ref, i) => {
              const doc = review.documents[ref.docIndex];
              if (!doc) return null;
              const pdfUrl = review.pdfUrls?.[doc.id];
              const styles = docStyles(review.globalStyles, doc);
              const first = ref.pageInDoc === 0;
              const active = issue && issue.documentId === doc.id && first ? issue : null;
              const editHere = editing && editing.documentId === doc.id ? editing.placeId : null;
              const label = `Page ${i + 1}`;
              const edit = {
                editing: editHere,
                onPlaceClick: (placeId: string) => a.startEdit(doc.id, placeId),
                editToolbar: editHere ? (
                  <EditToolbar style={styles[editHere]} onChange={(patch) => a.styleValue(doc.id, editHere, patch)} />
                ) : null,
                onEditCommit: (placeId: string, value: string) => {
                  if (value.trim() !== (doc.values[placeId] ?? "")) a.editValue(doc.id, placeId, value.trim());
                  a.stopEdit();
                },
                onEditCancel: a.stopEdit,
              };
              return (
                <div
                  key={`${doc.id}:${ref.pageInDoc}`}
                  ref={(el) => {
                    slots.current[i] = el;
                  }}
                  data-page-slot={i}
                  className="relative shrink-0"
                  style={{ minHeight: slotH(i) }}
                >
                  {!near.has(i) && !editHere && i !== issuePage ? (
                    <div aria-label={label} role="img" className="bg-white shadow-m" style={{ height: slotH(i) }} />
                  ) : pdfUrl ? (
                    <PdfReviewPage
                      url={pdfUrl}
                      pageIndex={ref.pageInDoc}
                      width={pageW}
                      places={places}
                      values={doc.values}
                      highlight={active?.placeId}
                      issues={first ? issuesByDoc.get(doc.id) : undefined}
                      editStyle={editHere ? styles[editHere] : undefined}
                      ariaLabel={label}
                      onAnchor={active ? onAnchor : undefined}
                      onAspect={i === 0 ? setAspect : undefined}
                      onIssueHover={onIssueHover}
                      onIssueOpen={showIssue}
                      {...edit}
                    />
                  ) : (
                    <ScaledPage scale={scale}>
                      <HallTicket
                        values={doc.values}
                        labels={review.labels}
                        styles={styles}
                        highlight={active?.placeId}
                        pageInDoc={ref.pageInDoc}
                        twoPages={doc.pageCount > 1}
                        ariaLabel={label}
                        {...edit}
                      />
                    </ScaledPage>
                  )}
                  {pdfUrl && editHere === null && i === ui.page && saving > 0 && !failed && (
                    <span
                      role="status"
                      className="pointer-events-none absolute top-3 right-3 z-[4] inline-flex items-center gap-2 rounded-full bg-navy/90 px-3 py-1.5 text-[13px] leading-[18px] font-semibold text-white shadow-m"
                    >
                      <LoaderCircle size={14} strokeWidth={2.2} className="animate-spin" aria-hidden />
                      Updating page…
                    </span>
                  )}
                  {showCard && issue && i === issuePage && (
                    <IssueCard
                      ref={cardRef}
                      issue={issue}
                      index={issueIndex}
                      total={open.length}
                      page={issuePage + 1}
                      place={places.find((p) => p.id === issue.placeId)}
                      value={issueDoc?.values[issue.placeId] ?? ""}
                      sameType={sameType}
                      duplicatePages={duplicatePages}
                      fixing={ui.fixing}
                      style={{ left: cardLeft, top: cardTop }}
                      arrowTop={beside ? arrowTop : null}
                      onFix={() => a.fixIssue(issue.id)}
                      onFixAll={() => a.fixAllOfType(issue.type)}
                      onEdit={() => a.startEdit(issue.documentId, issue.placeId)}
                      onDismiss={() => a.dismissIssue(issue.id)}
                      onClose={a.closeIssueCard}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute right-0 bottom-0 left-0 h-[150px]"
          style={{ background: "linear-gradient(var(--fade), var(--canvas) 80%)" }}
        />
        <div className="absolute bottom-[26px] left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-white p-1 text-[13px] font-semibold whitespace-nowrap shadow-m">
          <IconButton aria-label="Previous page" className="size-8" disabled={ui.page === 0} onClick={() => a.goToPage(ui.page - 1)}>
            <ChevronLeft size={16} strokeWidth={2} aria-hidden />
          </IconButton>
          <span className="px-0.5 tabular-nums" aria-live="polite">
            Page {ui.page + 1} of {pages.length}
          </span>
          <IconButton
            aria-label="Next page"
            className="size-8"
            disabled={ui.page >= pages.length - 1}
            onClick={() => a.goToPage(ui.page + 1)}
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden />
          </IconButton>
          <span aria-hidden className="mx-1 h-[18px] w-px bg-border" />
          <IconButton aria-label="Zoom out" className="size-8" disabled={ui.zoom <= 40} onClick={() => a.setZoom(ui.zoom - 10)}>
            <ZoomOut size={16} strokeWidth={2} aria-hidden />
          </IconButton>
          <span className="w-9 text-center tabular-nums">{ui.zoom}%</span>
          <IconButton aria-label="Zoom in" className="size-8" disabled={ui.zoom >= 160} onClick={() => a.setZoom(ui.zoom + 10)}>
            <ZoomIn size={16} strokeWidth={2} aria-hidden />
          </IconButton>
        </div>
        {ui.panel !== "ai" && (
          <button type="button" className="df-fab absolute right-6 bottom-5" onClick={a.openAi}>
            <span className="df-spark">
              <Sparkles size={16} strokeWidth={1.8} aria-hidden />
            </span>
            Ask AI
          </button>
        )}
      </main>
      {ui.panel === "ai" && (
        <AiPanel
          messages={ui.ai.messages}
          applyTo={ui.ai.applyTo}
          chosenPages={ui.ai.chosenPages}
          busy={ui.ai.busy}
          pageCount={pages.length}
          canUndo={hasPast}
          onSend={a.sendAi}
          onApplyTo={a.setApplyTo}
          onChosenPages={a.setChosenPages}
          onUndo={a.undo}
          onClose={a.closeAi}
        />
      )}
    </div>
  );
}
