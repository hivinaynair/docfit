"use client";

import { useRef } from "react";
import { HallTicket, ScaledPage } from "@/components/document/hall-ticket";
import { TemplatePreview } from "@/components/document/template-preview";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { ReplaceDialog, RemoveDialog } from "@/components/upload/confirm-dialogs";
import { Dropzone } from "@/components/upload/dropzone";
import { FileCard } from "@/components/upload/file-card";
import { HiddenFileInput } from "@/components/upload/file-input";
import { FileProblem } from "@/components/upload/file-problem";
import { TemplateIllustration } from "@/components/upload/illustrations";
import { FoundItem, ReadingCard } from "@/components/upload/reading-card";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { templateProblemCopy } from "@/lib/project/copy";
import { TEMPLATE_ACCEPT, formatSize } from "@/lib/project/files";
import type { Template } from "@/lib/project/types";
import { PrivacyLine, UploadHead } from "./spreadsheet-step";

const READING_STAGES = ["File opened", "Reading the layout", "Finding places to fill", "Saving fonts and spacing"];

const TITLE = "Add template";
const LEAD = "Add the template your documents should follow.";

export function TemplateStep() {
  const slot = useProject((s) => s.template);
  const dialog = useProject((s) => s.dialog);
  const matchStarted = useProject((s) => s.match.status !== "idle");
  const a = useActions();
  const nav = useProjectNav();
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = () => fileInput.current?.click();

  let body: React.ReactNode;
  let wrap = "";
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
          <PrivacyLine>Your layout stays as it is</PrivacyLine>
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
      wrap = "!max-w-[880px]";
      body =
        slot.data.places.length > 0 ? (
          <>
            <UploadHead title={TITLE} lead="Next, we match your spreadsheet to it." />
            <TemplateSummary template={slot.data} onDelete={() => a.openDialog({ kind: "remove", target: "template" })} onReplace={() => a.openDialog({ kind: "replace", target: "template" })} />
          </>
        ) : (
          <>
            <UploadHead title={TITLE} lead="We couldn't find places to fill. Add a different template to continue." />
            <TemplateSummary template={slot.data} onDelete={() => a.openDialog({ kind: "remove", target: "template" })} onReplace={choose} />
          </>
        );
      break;
    case "problem":
      body = (
        <>
          <UploadHead title={TITLE} lead={LEAD} />
          <FileProblem
            copy={templateProblemCopy(slot.problem, slot.file)}
            onDropFile={a.uploadTemplate}
            onPrimary={() => {
              if (slot.problem === "readFailed") a.uploadTemplate(slot.file);
              else if (slot.problem === "looksLikeSpreadsheet") {
                a.keepAsSpreadsheet();
                nav.goTo("spreadsheet");
              } else choose();
            }}
            onSecondary={choose}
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
        <main className={`df-wrap ${wrap}`}>{body}</main>
      </PageScroll>
      <AppFooter
        onPrevious={() => nav.goTo("spreadsheet")}
        primaryEnabled={canContinue}
        onPrimary={() => nav.goTo("match")}
      />
      <HiddenFileInput ref={fileInput} accept={TEMPLATE_ACCEPT} onFile={a.uploadTemplate} label="Choose a template" />
      <ProjectToast />
      {slot.status === "ready" && (
        <>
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
          <RemoveDialog
            open={dialog?.kind === "remove" && dialog.target === "template"}
            target="template"
            fileName={fileName}
            resetsMatches={matchStarted}
            onOpenChange={(o) => !o && a.closeDialog()}
            onConfirm={a.removeTemplate}
          />
        </>
      )}
    </AppFrame>
  );
}

function TemplateSummary({
  template,
  onDelete,
  onReplace,
}: {
  template: Template;
  onDelete: () => void;
  onReplace: () => void;
}) {
  const n = template.places.length;
  return (
    <div className="flex w-full items-stretch gap-5">
      <div className="df-glow box-border flex min-h-[460px] flex-[0_0_360px] flex-col items-center justify-center !rounded-2xl py-5">
        {template.previewUrl ? (
          <TemplatePreview url={template.previewUrl} places={template.places} pageCount={template.pageCount} width={270} />
        ) : n > 0 ? (
          <ScaledPage scale={270 / 540} className="shadow-[0_10px_30px_rgba(20,33,61,.12)]">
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
      <div className="flex min-w-0 flex-[1_1_0] flex-col gap-4">
        <FileCard
          kind="template"
          name={template.file.name}
          meta={`${formatSize(template.file.size)} · ${template.pageCount} ${template.pageCount === 1 ? "page" : "pages"} · ${template.pageSize}`}
          onDelete={onDelete}
          onReplace={onReplace}
        />
        <div className="df-card flex flex-1 flex-col gap-4 p-6">
          {n > 0 ? (
            <ul className="df-checklist">
              <FoundItem>
                <b>{n}</b> {n === 1 ? "place" : "places"} to fill found
              </FoundItem>
            </ul>
          ) : (
            <>
              <div className="df-warnbar">
                <span className="df-warnbar__dot" aria-hidden>
                  !
                </span>
                <span className="flex-1">
                  <b>0</b> places to fill found
                </span>
              </div>
              <p className="m-0 text-[14px] leading-5 text-text-2">
                We couldn&apos;t find any fields or placeholders in this document where your spreadsheet can be added. Add a
                different template to continue.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Plain text page used when no places were found (TemplateNoPlaces board). */
function NoPlacesPage() {
  const line = (w?: string) => <span className="h-[5px] rounded-[3px] bg-[#eef1f6]" style={{ width: w }} />;
  return (
    <div
      aria-label="Template preview: no places to fill"
      role="img"
      className="box-border flex h-[410px] w-[306px] flex-col gap-3 rounded-[6px] bg-white px-6 py-[26px] shadow-[0_10px_30px_rgba(20,33,61,.12)]"
    >
      <div className="flex items-center gap-2.5">
        <span className="size-[26px] rounded-full bg-border" />
        <span className="flex flex-1 flex-col items-center gap-1">
          <span className="h-[5px] w-[120px] rounded-[3px] bg-navy" />
          <span className="h-[3px] w-[70px] rounded-[2px] bg-border-strong" />
        </span>
      </div>
      <span className="h-2.5 rounded bg-[#f1f4f9]" />
      <span className="text-[11px] leading-4 text-text-2">
        This is to confirm that the student has been enrolled for the annual examination this year.
      </span>
      {line()}
      {line()}
      {line("70%")}
      <span className="mt-1.5 text-[11px] leading-4 text-text-2">Please bring this document with you on the day.</span>
      {line()}
      {line("55%")}
    </div>
  );
}
