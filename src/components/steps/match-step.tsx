"use client";

import { useEffect } from "react";
import { FailureCard } from "@/components/match/match-failed";
import { ContinueMatchDialog, JoinDialog, SameTextDialog } from "@/components/match/match-dialogs";
import { MatchTable } from "@/components/match/match-table";
import { MatchingProgress } from "@/components/match/matching-progress";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { countMatches, matchStatus } from "@/lib/project/derive";

export function MatchStep({ autoStart = true }: { autoStart?: boolean }) {
  const slot = useProject((s) => s.match);
  const sheet = useProject((s) => s.spreadsheet);
  const template = useProject((s) => s.template);
  const dialog = useProject((s) => s.dialog);
  const sameTextFor = useProject((s) => s.matchUi.sameTextFor);
  const a = useActions();
  const nav = useProjectNav();

  const ready = sheet.status === "ready" && template.status === "ready";
  useEffect(() => {
    if (autoStart && ready && slot.status === "idle") a.startMatching();
  }, [autoStart, ready, slot.status, a]);

  const places = template.status === "ready" ? template.data.places : [];
  const columns = sheet.status === "ready" ? sheet.data.columns : [];

  const goOn = () => {
    a.closeDialog();
    nav.goTo("review");
  };

  let body: React.ReactNode = null;
  let footer: React.ReactNode = (
    <AppFooter onPrevious={() => nav.goTo("template")} primaryEnabled={false} />
  );

  if (slot.status === "matching" || slot.status === "idle") {
    body = (
      <MatchingProgress
        places={places}
        done={slot.status === "matching" ? slot.done : 0}
        total={slot.status === "matching" ? slot.total : places.length}
        preview={slot.status === "matching" ? slot.preview : {}}
        onCancel={() => {
          a.cancelMatching();
          nav.goTo("template");
        }}
      />
    );
    footer = null; // Cancel sits under the progress
  } else if (slot.status === "failed") {
    body = (
      <FailureCard
        heading="Match fields"
        title="We couldn't match your spreadsheet to your template"
        body="Check your connection and try again."
        primary="Try again"
        secondary="Start again with new files"
        onPrimary={a.startMatching}
        onSecondary={() => {
          a.removeTemplate();
          a.removeSpreadsheet();
          nav.goTo("spreadsheet");
        }}
      />
    );
    // Back only: there is nothing to continue to until matching works.
    footer = <AppFooter showPrimary={false} onPrevious={() => nav.goTo("template")} />;
  } else {
    const { matched, unsure, empty } = countMatches(slot.matches);
    const unmatched = places.filter((p) => !slot.matches.some((m) => m.placeId === p.id));
    const emptyPlaces = [
      ...slot.matches.filter((m) => matchStatus(m) === "empty").map((m) => m.placeId),
      ...unmatched.map((p) => p.id),
    ];
    const label = (id: string) => places.find((p) => p.id === id)?.label ?? id;
    const joinPlaceId = dialog?.kind === "join" ? dialog.placeId : null;
    const emptyCount = empty + unmatched.length;

    body = (
      <>
        <MatchTable places={places} columns={columns} matches={slot.matches} />
        <JoinDialog
          open={!!joinPlaceId}
          place={places.find((p) => p.id === joinPlaceId)}
          match={slot.matches.find((m) => m.placeId === joinPlaceId)}
          columns={columns}
          sampleRow={sheet.status === "ready" ? sheet.data.rows[0] : undefined}
          onOpenChange={(o) => !o && a.closeDialog()}
          onJoin={(ids, sep) => joinPlaceId && a.joinColumns(joinPlaceId, ids, sep)}
        />
        <SameTextDialog
          open={!!sameTextFor}
          place={places.find((p) => p.id === sameTextFor)}
          match={slot.matches.find((m) => m.placeId === sameTextFor)}
          onOpenChange={(o) => !o && a.setSameText(null)}
          onUse={(text) => sameTextFor && a.setMatchSource(sameTextFor, { kind: "text", text })}
        />
        <ContinueMatchDialog
          open={dialog?.kind === "continueMatch"}
          emptyPlaces={emptyPlaces.map(label)}
          unsurePlaces={slot.matches.filter((m) => matchStatus(m) === "unsure").map((m) => label(m.placeId))}
          onOpenChange={(o) => !o && a.closeDialog()}
          onContinue={goOn}
        />
      </>
    );
    footer = (
      <AppFooter
        status={
          <div role="status" className="flex flex-1 flex-wrap items-center gap-4 text-[14px] leading-5 text-text">
            <StatusDot color="var(--leaf)" n={matched} label="matched" />
            {unsure > 0 && <StatusDot color="#f4b740" n={unsure} label="to check" />}
            {emptyCount > 0 && <StatusDot color="var(--issue)" n={emptyCount} label="empty" />}
          </div>
        }
        onPrevious={() => nav.goTo("template")}
        primaryLabel="Looks good, continue"
        onPrimary={() => {
          if (a.requestContinue()) nav.goTo("review");
        }}
      />
    );
  }

  return (
    <AppFrame>
      <AppHeader step="match" />
      <PageScroll>{body}</PageScroll>
      {footer}
    </AppFrame>
  );
}

function StatusDot({ color, n, label }: { color: string; n: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="size-2.5 rounded-[50%]" style={{ background: color }} />
      <strong>{n}</strong> {label}
    </span>
  );
}
