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

export const TEMPLATE_HEAD = {
  title: "Add your template",
  lead: "Upload the Word document you want filled in, like a certificate or a letter.",
};

export function TemplateStep() {
  const slot = useProject((s) => s.template);
  const dialog = useProject((s) => s.dialog);
  const matchStarted = useProject((s) => s.match.status !== "idle");
  const a = useActions();
  const nav = useProjectNav();
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = () => fileInput.current?.click();

  let body: React.ReactNode;
  let wrap = "max-w-[820px]";
  switch (slot.status) {
    case "empty":
      body = (
        <>
          <UploadHead {...TEMPLATE_HEAD} />
          <Dropzone
            illustration={<TemplateIllustration />}
            title="Drop your template here"
            formats={["DOCX"]}
            accept={TEMPLATE_ACCEPT}
            onFile={a.uploadTemplate}
          />
          <PrivacyLine>Your layout, fonts and spacing stay exactly as they are</PrivacyLine>
        </>
      );
      break;
    case "reading":
      body = (
        <>
          <UploadHead title="Reading your template" lead="This usually takes a few seconds." />
          <div className="w-full">
            <ReadingCard
              file={slot.file}
              stages={READING_STAGES}
              stage={slot.stage}
              fraction={slot.fraction}
              onCancel={a.cancelTemplate}
            />
          </div>
        </>
      );
      break;
    case "ready":
      wrap = "max-w-[1000px]";
      body =
        slot.data.places.length > 0 ? (
          <>
            <UploadHead
              title="Your template is uploaded"
              lead="Here's what we found. Next, we match your spreadsheet to it."
            />
            <TemplateSummary template={slot.data} onDelete={() => a.openDialog({ kind: "remove", target: "template" })} onReplace={() => a.openDialog({ kind: "replace", target: "template" })} />
          </>
        ) : (
          <>
            <UploadHead title="We couldn't find places to fill" lead="Add a different template to continue." />
            <TemplateSummary template={slot.data} onDelete={() => a.openDialog({ kind: "remove", target: "template" })} onReplace={choose} />
          </>
        );
      break;
    case "problem":
      body = (
        <>
          <UploadHead {...TEMPLATE_HEAD} />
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
    <div className="flex w-full items-stretch gap-6">
      <div className="df-glow box-border flex min-h-[560px] flex-[0_0_440px] flex-col items-center justify-center py-7">
        {template.previewUrl ? (
          <TemplatePreview url={template.previewUrl} places={template.places} pageCount={template.pageCount} />
        ) : n > 0 ? (
          <ScaledPage scale={306 / 540} className="shadow-[0_10px_30px_rgba(20,33,61,.12)]">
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
      <div className="flex min-w-0 flex-[1_1_0] flex-col gap-5">
        <FileCard
          kind="template"
          name={template.file.name}
          meta={`${formatSize(template.file.size)} · ${template.pageCount} page · ${template.pageSize}`}
          onDelete={onDelete}
          onReplace={onReplace}
        />
        <div className="df-card flex flex-1 flex-col gap-4 p-7">
          <p className="df-label">What we found</p>
          {n > 0 ? (
            <>
              <ul className="df-checklist">
                <FoundItem>File opened</FoundItem>
                <FoundItem>Layout, fonts and spacing saved</FoundItem>
                <FoundItem>
                  <b>{n}</b> places to fill found
                </FoundItem>
              </ul>
              <ul className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0" aria-label="Places to fill">
                {template.places.map((p) => (
                  <li key={p.id} className="df-pill">
                    {p.label}
                  </li>
                ))}
              </ul>
            </>
          ) : (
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
              <p className="m-0 text-[16px] leading-6 text-text-2">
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
