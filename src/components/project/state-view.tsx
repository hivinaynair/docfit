"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { HallTicket } from "@/components/document/hall-ticket";
import { MatchStep } from "@/components/steps/match-step";
import { ReviewStep } from "@/components/steps/review-step";
import { SpreadsheetStep } from "@/components/steps/spreadsheet-step";
import { TemplateStep } from "@/components/steps/template-step";
import { ProjectNavProvider, ProjectStoreProvider, useLocalProjectStore, type ProjectNav } from "@/lib/project/context";
import { autoMatches, fillDocuments, findIssues } from "@/lib/mock/backend";
import { classSpreadsheet } from "@/lib/mock/spreadsheet";
import { getStateFixture } from "@/lib/mock/states";
import { HALL_TICKET_PLACES, hallTicketTemplate } from "@/lib/mock/template";
import type { StepId } from "@/lib/project/types";

/** One gallery state: a local store seeded with the fixture; steps switch in place. */
export function StateView({ id }: { id: string }) {
  if (id.startsWith("document-")) return <DocumentView id={id} />;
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
