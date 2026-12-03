"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SignInScreen } from "@/components/auth/sign-in-screen";
import { HallTicket } from "@/components/document/hall-ticket";
import { ProjectsScreen } from "@/components/projects/projects-screen";
import { MatchStep } from "@/components/steps/match-step";
import { ReviewStep } from "@/components/steps/review-step";
import { SpreadsheetStep } from "@/components/steps/spreadsheet-step";
import { TemplateStep } from "@/components/steps/template-step";
import { ProjectNavProvider, ProjectStoreProvider, useLocalProjectStore, type ProjectNav } from "@/lib/project/context";
import { autoMatches, fillDocuments, findIssues } from "@/lib/mock/backend";
import { classSpreadsheet } from "@/lib/mock/spreadsheet";
import { GALLERY_USER, getStateFixture } from "@/lib/mock/states";
import { HALL_TICKET_PLACES, hallTicketTemplate } from "@/lib/mock/template";
import type { StepId } from "@/lib/project/types";

/** One gallery state: a local store seeded with the fixture; steps switch in place. */
export function StateView({ id }: { id: string }) {
  if (id.startsWith("document-")) return <DocumentView id={id} />;
  if (id === "sign-in") return <SignInScreen preview />;
  if (id === "sign-in-error") return <SignInScreen preview error="failed" />;
  if (id.startsWith("projects-")) return <ProjectsScreen preview user={GALLERY_USER} projects={id === "projects-empty" ? [] : GALLERY_PROJECTS} />;
  return <FixtureView id={id} />;
}

function FixtureView({ id }: { id: string }) {
  const fixture = getStateFixture(id)!;
  const store = useLocalProjectStore(fixture.state);
  const [step, setStep] = useState<StepId>(fixture.step);
  const router = useRouter();
  const nav = useMemo<ProjectNav>(
    () => ({
      hrefFor: () => null,
      goTo: (s) => {
        if (s === "export") {
          store.getState().openExport();
          setStep("review");
        } else setStep(s);
      },
      leave: (href) => router.push(href === "/" ? "/states" : href),
    }),
    [store, router]
  );
  return (
    <ProjectStoreProvider store={store}>
      <ProjectNavProvider value={nav}>
        {step === "spreadsheet" && <SpreadsheetStep />}
        {step === "template" && <TemplateStep />}
        {step === "match" && <MatchStep />}
        {(step === "review" || step === "export") && <ReviewStep />}
      </ProjectNavProvider>
    </ProjectStoreProvider>
  );
}

const GALLERY_PROJECTS = [
  { id: "p1", name: "Class 10 hall tickets", docs: 40, opened: "2026-12-02", sheet: true, tpl: true },
  { id: "p2", name: "Class 9 report cards", docs: 0, opened: "2026-11-28", sheet: true, tpl: false },
  { id: "p3", name: "Sports day certificates", docs: 120, opened: "2026-11-20", sheet: true, tpl: true },
].map((p) => ({
  id: p.id,
  name: p.name,
  updatedAt: `${p.opened}T10:00:00.000Z`,
  lastUsedAt: `${p.opened}T10:00:00.000Z`,
  documentCount: p.docs,
  hasSpreadsheet: p.sheet,
  hasTemplate: p.tpl,
  deleteAfter: new Date(new Date(`${p.opened}T10:00:00.000Z`).getTime() + 30 * 86400_000).toISOString(),
}));

function DocumentView({ id }: { id: string }) {
  const docs = useMemo(() => {
    const s = classSpreadsheet();
    const t = hallTicketTemplate();
    const m = autoMatches(t).map((x) => (x.placeId === "teacher" ? { ...x, source: { kind: "text" as const, text: "Mrs. S. Deshpande" } } : x));
    return findIssues(fillDocuments(s, t, m), t, m).documents;
  }, []);
  // First student, the long exam centre, and the one that runs onto a second page.
  const long = docs.find((d) => d.pageCount > 1)!;
  return (
    <div className="df-frame min-h-dvh">
      <main className="df-dots flex min-h-[calc(100dvh-32px)] flex-wrap items-start justify-center gap-10 rounded-[20px] p-10">
        {id === "document-template" ? (
          <HallTicket values={null} places={HALL_TICKET_PLACES.map((p) => p.id)} ariaLabel="Template" />
        ) : (
          <>
            <HallTicket values={docs[0].values} ariaLabel="Page 1" />
            <HallTicket values={long.values} twoPages ariaLabel="Long exam centre, page 1" />
            <HallTicket values={long.values} twoPages pageInDoc={1} ariaLabel="Long exam centre, page 2" />
          </>
        )}
      </main>
    </div>
  );
}
