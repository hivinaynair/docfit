"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CloudAlert, CloudCheck, History, LoaderCircle, Redo2, Sparkles, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { HallTicket, PAGE_W, ScaledPage } from "@/components/document/hall-ticket";
import { FailureCard } from "@/components/match/match-failed";
import { AiPanel } from "@/components/review/ai-panel";
import { EditToolbar } from "@/components/review/edit-toolbar";
import { ExportDialog } from "@/components/review/export-dialog";
import { IssueCard } from "@/components/review/issue-card";
import { PagesSidebar } from "@/components/review/pages-sidebar";
import { PdfReviewPage } from "@/components/review/pdf-review-page";
import { ReviewPreparing } from "@/components/review/preparing";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { IconButton } from "@/components/ui/button";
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
      <AppHeader step="review" tools={ready ? <HeaderTools /> : undefined} />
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
              onCancel={() => {
                a.cancelPreparing();
                nav.goTo("match");
              }}
            />
          )}
        </PageScroll>
      )}
      {ready && (
        <AppFooter onPrevious={() => nav.goTo("match")} primaryLabel="Download" onPrimary={a.openExport} />
      )}
      <ExportFlow />
      <ProjectToast className={ready ? "bottom-[176px]" : undefined} />
    </AppFrame>
  );
}

function HeaderTools() {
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
    <>
      <IconButton aria-label="Undo" disabled={!canUndo} onClick={a.undo}>
        <Undo2 size={20} strokeWidth={1.8} aria-hidden />
      </IconButton>
      <IconButton aria-label="Redo" disabled={!canRedo} onClick={a.redo}>
        <Redo2 size={20} strokeWidth={1.8} aria-hidden />
      </IconButton>
      <Popover>
        <PopoverTrigger asChild>
          <IconButton aria-label="Your changes">
            <History size={20} strokeWidth={1.8} aria-hidden />
          </IconButton>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[260px] p-4 text-[14px] leading-5 text-text-2">
          <strong className="text-text">Your changes</strong>
          {changes === 0
            ? "No changes yet."
            : `${changes} ${changes === 1 ? "change" : "changes"} since your documents were made. Use Undo to take one back.`}
        </PopoverContent>
      </Popover>
      <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
      <SaveStatus />
    </>
  );
}

/** Replaces "Save as draft": every change is saved as you go. */
function SaveStatus() {
  const { saving, failed } = useProject((s) => s.sync);
  const [Icon, text, tone] = failed
    ? [CloudAlert, "Couldn't save", "text-issue"]
    : saving > 0
      ? [LoaderCircle, "Saving…", "text-text-2"]
      : [CloudCheck, "Saved", "text-text-2"];
  return (
    <span role="status" aria-live="polite" className={`flex items-center gap-1.5 px-1 text-[14px] leading-5 font-medium ${tone}`}>
      <Icon size={18} strokeWidth={1.8} aria-hidden className={saving > 0 && !failed ? "animate-spin" : undefined} />
      {text}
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

  const pageRef = pages[ui.page] ?? pages[0];
  const doc = review.documents[pageRef?.docIndex ?? 0];
  const styles = doc ? docStyles(review.globalStyles, doc) : {};
  const issueIndex = open.findIndex((i) => i.id === ui.activeIssueId);
  const issue = issueIndex >= 0 ? open[issueIndex] : null;
  const issueHere = issue && doc && issue.documentId === doc.id && pageRef.pageInDoc === 0 ? issue : null;
  const editing = ui.editing && doc && ui.editing.documentId === doc.id ? ui.editing.placeId : null;

  const scale = ui.zoom / 80;
  const pageW = PAGE_W * scale;
  const [scrollRef, { width: viewW, height: viewH }] = useSize<HTMLDivElement>();
  const pdfUrl = doc ? review.pdfUrls?.[doc.id] : undefined;
  // Where the issue was found on the rendered page (null: not found, so no highlight).
  const [anchorY, setAnchorY] = useState<number | null>(null);

  // Issue card placement: next to the issue's row, right of the page (pulled in when there's no room),
  // kept clear of the page/zoom pill and Ask AI button at the bottom.
  const rowY = issueHere ? (pdfUrl ? (anchorY ?? 60 * scale) : (PLACE_Y[issueHere.placeId] ?? 200) * scale) : 0;
  const usableH = Math.max(CARD_H + 16, viewH - 96);
  const scrollNeed = issueHere ? Math.max(0, rowY + 40 - usableH) : 0;
  const cardTop = Math.max(scrollNeed + 8, Math.min(rowY - 28, scrollNeed + usableH - CARD_H));
  const arrowTop = Math.max(14, Math.min(CARD_H - 40, rowY - cardTop - 6));
  const idealLeft = pageW + 16;
  const maxLeft = viewW ? viewW - 12 - 280 - Math.max(0, (viewW - pageW) / 2) : idealLeft;
  const cardLeft = Math.min(idealLeft, maxLeft);

  // Show the top of the page, scrolling only as far as needed to keep the issue card in view.
  const measured = viewH > 0;
  useEffect(() => {
    if (!measured) return;
    scrollRef.current?.scrollTo({ top: scrollNeed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.page, ui.activeIssueId, measured]);

  const sameType = issue ? open.filter((i) => i.type === issue.type).length : 0;
  const duplicatePages =
    issue?.type === "duplicate"
      ? review.documents
          .filter((d) => {
            const own = review.documents.find((x) => x.id === issue.documentId)?.values[issue.placeId];
            return !!own && d.values[issue.placeId] === own;
          })
          .map((d) => firstPageOf(pages, d.id) + 1)
      : undefined;
  const showCard = !!issueHere && ui.issueCard && !editing && ui.panel !== "ai";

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
        <div className="flex shrink-0 justify-center px-6 pt-5 pb-4">
          {open.length === 0 ? (
            <div
              role="status"
              className="df-issuebar box-border w-[540px] max-w-full p-3.5"
              style={{ background: "linear-gradient(90deg, var(--cobalt-subtle), var(--lime-tint))" }}
            >
              <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-leaf text-white">
                <Check size={18} strokeWidth={3} />
              </span>
              <strong className="flex-1 text-[14px] leading-5 font-bold">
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
        <div ref={scrollRef} className="df-scroll relative min-h-0 flex-1 overflow-auto px-6">
          <div className="relative mx-auto pb-[120px]" style={{ width: pageW }}>
            {doc && pdfUrl && (
              <PdfReviewPage
                url={pdfUrl}
                pageIndex={pageRef.pageInDoc}
                width={pageW}
                places={places}
                values={doc.values}
                highlight={issueHere?.placeId}
                editing={editing}
                editStyle={editing ? styles[editing] : undefined}
                ariaLabel={`Page ${ui.page + 1}`}
                onAnchor={setAnchorY}
                onPlaceClick={(placeId) => a.startEdit(doc.id, placeId)}
                editToolbar={
                  editing ? <EditToolbar style={styles[editing]} onChange={(patch) => a.styleValue(doc.id, editing, patch)} /> : null
                }
                onEditCommit={(placeId, value) => {
                  if (value.trim() !== (doc.values[placeId] ?? "")) a.editValue(doc.id, placeId, value.trim());
                  a.stopEdit();
                }}
                onEditCancel={a.stopEdit}
              />
            )}
            {doc && pdfUrl && saving > 0 && !failed && (
              <span
                role="status"
                className="pointer-events-none absolute top-3 right-3 z-[4] inline-flex items-center gap-2 rounded-full bg-navy/90 px-3 py-1.5 text-[13px] leading-[18px] font-semibold text-white shadow-m"
              >
                <LoaderCircle size={14} strokeWidth={2.2} className="animate-spin" aria-hidden />
                Updating page…
              </span>
            )}
            {doc && !pdfUrl && (
              <ScaledPage scale={scale}>
                <HallTicket
                  values={doc.values}
                  labels={review.labels}
                  styles={styles}
                  highlight={issueHere?.placeId}
                  editing={editing}
                  pageInDoc={pageRef.pageInDoc}
                  twoPages={doc.pageCount > 1}
                  ariaLabel={`Page ${ui.page + 1}`}
                  onPlaceClick={(placeId) => a.startEdit(doc.id, placeId)}
                  editToolbar={
                    editing ? (
                      <EditToolbar style={styles[editing]} onChange={(patch) => a.styleValue(doc.id, editing, patch)} />
                    ) : null
                  }
                  onEditCommit={(placeId, value) => {
                    if (value.trim() !== (doc.values[placeId] ?? "")) a.editValue(doc.id, placeId, value.trim());
                    a.stopEdit();
                  }}
                  onEditCancel={a.stopEdit}
                />
              </ScaledPage>
            )}
            {showCard && issue && (
              <IssueCard
                issue={issue}
                index={issueIndex}
                total={open.length}
                page={ui.page + 1}
                place={places.find((p) => p.id === issue.placeId)}
                value={doc?.values[issue.placeId] ?? ""}
                sameType={sameType}
                duplicatePages={duplicatePages}
                fixing={ui.fixing}
                style={{ left: cardLeft, top: cardTop }}
                arrowTop={cardLeft < idealLeft ? null : arrowTop}
                onFix={() => a.fixIssue(issue.id)}
                onFixAll={() => a.fixAllOfType(issue.type)}
                onEdit={() => a.startEdit(issue.documentId, issue.placeId)}
                onDismiss={() => a.dismissIssue(issue.id)}
                onClose={a.closeIssueCard}
              />
            )}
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
              <Sparkles size={20} strokeWidth={1.8} aria-hidden />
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
