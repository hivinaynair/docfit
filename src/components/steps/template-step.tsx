"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { HallTicket, ScaledPage } from "@/components/document/hall-ticket";
import { TemplatePreview } from "@/components/document/template-preview";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { ReplaceDialog } from "@/components/upload/confirm-dialogs";
import { Dropzone } from "@/components/upload/dropzone";
import { FileCard } from "@/components/upload/file-card";
import { HiddenFileInput } from "@/components/upload/file-input";
import { FileProblem } from "@/components/upload/file-problem";
import { TemplateIllustration } from "@/components/upload/illustrations";
import { FoundItem, ReadingCard } from "@/components/upload/reading-card";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { templateProblemCopy } from "@/lib/project/copy";
import { TEMPLATE_ACCEPT, formatSize } from "@/lib/project/files";
import type { Template, TemplateCheck } from "@/lib/project/types";
import { UploadHead } from "./spreadsheet-step";

const READING_STAGES = ["File opened", "Reading the layout", "Finding places to fill", "Saving fonts and spacing"];

const TITLE = "Add template";
const LEAD = "Add the template your documents should follow.";

export function TemplateStep() {
  const slot = useProject((s) => s.template);
  const dialog = useProject((s) => s.dialog);
  const matchStarted = useProject((s) => s.match.status !== "idle");
  const a = useActions();
  const nav = useProjectNav();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = () => fileInput.current?.click();

  let body: React.ReactNode;
  switch (slot.status) {
    case "empty":
      body = (
        <>
          <UploadHead title={TITLE} lead={LEAD} />
          <Dropzone
            illustration={<TemplateIllustration />}
            title="Drop your template here"
            buttonLabel="Choose template"
            formats={["DOCX", "DOC", "PDF"]}
            accept={TEMPLATE_ACCEPT}
            onFile={a.uploadTemplate}
          />
        </>
      );
      break;
    case "reading":
      body = (
        <>
          <UploadHead title={TITLE} lead="Reading your file. This takes a few seconds." />
          <ReadingCard
            file={slot.file}
            stages={READING_STAGES}
            stage={slot.stage}
            fraction={slot.fraction}
            onCancel={a.cancelTemplate}
          />
        </>
      );
      break;
    case "ready":
      body =
        slot.data.places.length > 0 ? (
          <>
            <UploadHead done title="Template added" lead="Next, we match your spreadsheet to it." />
            <TemplateSummary template={slot.data} onReplace={() => a.openDialog({ kind: "replace", target: "template" })} />
          </>
        ) : (
          <>
            <UploadHead title={TITLE} lead="Add a different template to continue." />
            <TemplateSummary template={slot.data} onReplace={choose} />
          </>
        );
      break;
    case "problem":
      body = (
        <>
          <UploadHead title={TITLE} />
          <FileProblem
            copy={templateProblemCopy(slot.problem, slot.file)}
            onDropFile={a.uploadTemplate}
            onPrimary={() => {
              if (slot.problem === "readFailed" || slot.problem === "serverFailed") a.uploadTemplate(slot.file);
              else if (slot.problem === "looksLikeSpreadsheet") {
                a.keepAsSpreadsheet();
                nav.goTo("spreadsheet");
              } else choose();
            }}
            onSecondary={slot.problem === "tooLarge" ? () => router.push("/plans") : choose}
            keptName={slot.kept}
            onKeep={a.resetTemplate}
          />
        </>
      );
      break;
  }

  const fileName = slot.status === "ready" ? slot.data.file.name : "";
  const canContinue = slot.status === "ready" && slot.data.places.length > 0;

  return (
    <AppFrame>
      <AppHeader step="template" />
      <PageScroll>
        <main className="df-wrap">{body}</main>
      </PageScroll>
      {/* No footer while reading (Cancel is on the card). Back alone on a problem: there is no file to continue with yet. */}
      {slot.status !== "reading" && (
        <AppFooter
          onPrevious={() => nav.goTo("spreadsheet")}
          showPrimary={slot.status === "empty" || slot.status === "ready"}
          primaryEnabled={canContinue}
          onPrimary={() => nav.goTo("match")}
        />
      )}
      <HiddenFileInput ref={fileInput} accept={TEMPLATE_ACCEPT} onFile={a.uploadTemplate} label="Choose a template" />
      <ProjectToast />
      {slot.status === "ready" && (
        <ReplaceDialog
          open={dialog?.kind === "replace" && dialog.target === "template"}
          target="template"
          fileName={fileName}
          resetsMatches={matchStarted}
          onOpenChange={(o) => !o && a.closeDialog()}
          onConfirm={() => {
            a.closeDialog();
            choose();
          }}
        />
      )}
    </AppFrame>
  );
}

const listed = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join(", ")} and ${xs.length - 4} more` : xs.join(", "));

/** What the second look at the template could not settle: advice only, never in the way of Continue. */
function CheckNote({ check }: { check: TemplateCheck }) {
  const missed = check.missed.length;
  const unsure = check.unsure.length;
  if (!missed && !unsure) return null;
  return (
    <div className="df-warnbar !items-start" data-template-check>
      <span className="df-warnbar__dot" aria-hidden>
        !
      </span>
      <div className="flex flex-1 flex-col gap-1">
        {missed > 0 && (
          <p className="m-0">
            We may have missed <b>{missed}</b> {missed === 1 ? "field" : "fields"}: {listed(check.missed)}.
          </p>
        )}
        {unsure > 0 && (
          <p className="m-0">
            {unsure === 1 ? "One value" : `${unsure} values`} may not land in the right spot: {listed(check.unsure)}.
          </p>
        )}
        <p className="m-0 text-text-2">
          {missed > 0
            ? "Look at the page below. You can carry on, or mark a missing field in your file as {{Field name}} and add it again."
            : "Look at the page below. You can carry on and check the filled pages before you download."}
        </p>
      </div>
    </div>
  );
}

/** "A4" reads as "A4 portrait"; landscape and custom sizes already say what they are. */
const pageLabel = (size: string) => (/^[A-Za-z]+\d*$/.test(size) ? `${size} portrait` : size);

/** File, what was found, then the page with its places marked: one column. */
function TemplateSummary({ template, onReplace }: { template: Template; onReplace: () => void }) {
  const n = template.places.length;
  return (
    <div className="flex w-full flex-col gap-4">
      <FileCard
        name={template.file.name}
        meta={`${formatSize(template.file.size)} · ${template.pageCount} ${template.pageCount === 1 ? "page" : "pages"} · ${pageLabel(template.pageSize)}`}
        onReplace={onReplace}
      />
      <div className="df-card flex flex-col gap-4 px-6 py-5">
        {n > 0 ? (
          <ul className="df-checklist">
            <FoundItem>
              <b>{n}</b> {n === 1 ? "place" : "places"} to fill found
            </FoundItem>
          </ul>
        ) : null}
        {n > 0 && template.check ? <CheckNote check={template.check} /> : null}
        {n > 0 ? null : (
          <>
            <ul className="df-checklist">
              <FoundItem>File opened</FoundItem>
            </ul>
            <div className="df-warnbar">
              <span className="df-warnbar__dot" aria-hidden>
                !
              </span>
              <span className="flex-1">
                <b>0</b> places to fill found
              </span>
            </div>
            <p className="m-0 text-[14px] leading-5 text-text-2">
              We couldn&apos;t find any fields or placeholders in this document where your spreadsheet can be added.
            </p>
          </>
        )}
      </div>
      <div className="df-glow box-border flex w-full flex-col items-center justify-center !rounded-2xl">
        <div className="my-7">
          {template.previewUrl ? (
            <TemplatePreview url={template.previewUrl} places={template.places} pageCount={template.pageCount} width={270} />
          ) : n > 0 ? (
            <ScaledPage scale={270 / 540} className="[box-shadow:0_10px_30px_rgba(20,33,61,.12)]">
              <HallTicket
                values={null}
                places={template.places.map((p) => p.id)}
                ariaLabel="Template preview with the places to fill marked"
                className="shadow-none"
              />
            </ScaledPage>
          ) : (
            <NoPlacesPage />
          )}
        </div>
      </div>
    </div>
  );
}

/** Stand-in page used when no places were found and there is no preview to show (TplNoPlaces board). */
function NoPlacesPage() {
  return (
    <div aria-label="Template preview: no places to fill" role="img" className="h-[370px] w-[270px]">
      <div className="box-border flex h-[420px] w-[306px] origin-top-left scale-[.88] flex-col gap-1.5 rounded-[4px] bg-white px-6 py-[22px] leading-5 [box-shadow:0_10px_30px_rgba(20,33,61,.12)]">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-[30px] items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">
            SP
          </span>
          <span className="flex flex-col">
            <span className="text-[12px] font-bold text-navy">Sunrise Public School</span>
            <span className="text-[8.5px] text-text-2">Hall Ticket · Term 2 Examination</span>
          </span>
        </div>
        <div className="mt-2 mb-1.5 h-px bg-border" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="my-[9px] h-2 rounded bg-border" />
        ))}
        <span className="mt-2.5 text-[8.5px] leading-3 text-text-2">
          Please bring this ticket and a photo ID to the exam hall. Mobile phones are not allowed.
        </span>
        <div className="flex-1" />
        <div className="flex justify-between gap-4">
          <span className="flex-1 border-t border-border-input pt-[3px] text-[8px] text-text-2">Class teacher</span>
          <span className="flex-1 border-t border-border-input pt-[3px] text-[8px] text-text-2">Principal</span>
        </div>
      </div>
    </div>
  );
}
