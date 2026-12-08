"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, ShieldCheck } from "lucide-react";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { Button, TextButton } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReplaceDialog, RemoveDialog } from "@/components/upload/confirm-dialogs";
import { Dropzone } from "@/components/upload/dropzone";
import { FileCard } from "@/components/upload/file-card";
import { HiddenFileInput } from "@/components/upload/file-input";
import { FileProblem } from "@/components/upload/file-problem";
import { HeaderRowDialog } from "@/components/upload/header-row-dialog";
import { SpreadsheetIllustration } from "@/components/upload/illustrations";
import { PickSheet } from "@/components/upload/pick-sheet";
import { FoundItem, ReadingCard } from "@/components/upload/reading-card";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { spreadsheetProblemCopy } from "@/lib/project/copy";
import { SPREADSHEET_ACCEPT, formatSize } from "@/lib/project/files";
import type { Spreadsheet } from "@/lib/project/types";

const READING_STAGES = ["File opened", "Reading rows", "Finding columns", "Checking for empty rows"];

export function UploadHead({ title, lead }: { title: string; lead: React.ReactNode }) {
  return (
    <div className="df-head">
      <h1>{title}</h1>
      <p>{lead}</p>
    </div>
  );
}

const TITLE = "Add spreadsheet";
const LEAD = "Add the file with the information you want to put into your template.";

export function SpreadsheetStep() {
  const slot = useProject((s) => s.spreadsheet);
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
            illustration={<SpreadsheetIllustration />}
            title="Drag and drop your spreadsheet here"
            buttonLabel="Choose spreadsheet"
            formats={["XLSX", "XLS", "CSV"]}
            accept={SPREADSHEET_ACCEPT}
            onFile={a.uploadSpreadsheet}
          />
          <div className="flex items-center gap-3.5 rounded-[14px] border border-border bg-white px-4 py-3">
            <span className="df-ok df-ok--sq">
              <FlaskConical size={18} strokeWidth={1.7} aria-hidden />
            </span>
            <span className="flex flex-1 flex-col">
              <strong className="text-[15px] leading-[22px] font-semibold text-navy">No file handy?</strong>
              <span className="text-[14px] leading-5 text-text-2">Try Docfit with a sample spreadsheet and a sample template.</span>
            </span>
            <Button variant="secondary" onClick={a.trySample}>
              Try a sample
            </Button>
          </div>
          <PrivacyLine>Your files stay private</PrivacyLine>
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
            onCancel={a.cancelSpreadsheet}
          />
        </>
      );
      break;
    case "pickSheet":
      body = (
        <>
          <UploadHead
            title={TITLE}
            lead={
              <>
                <strong className="font-semibold text-text">{slot.file.name}</strong> has {slot.sheets.length} sheets. Pick one.
              </>
            }
          />
          <PickSheet sheets={slot.sheets} selectedId={slot.selectedId} onSelect={a.selectSheet} onChooseAnother={choose} />
        </>
      );
      break;
    case "ready":
      body = (
        <>
          <UploadHead title={TITLE} lead="Next, add your template." />
          <div className="flex w-full flex-col gap-4">
            <FileCard
              kind="spreadsheet"
              name={slot.data.file.name}
              meta={`${formatSize(slot.data.file.size)} · ${slot.data.sheetName}`}
              onDelete={() => a.openDialog({ kind: "remove", target: "spreadsheet" })}
              onReplace={() => a.openDialog({ kind: "replace", target: "spreadsheet" })}
            />
            <SpreadsheetFound sheet={slot.data} onChangeHeader={() => a.openDialog({ kind: "headerRow" })} />
          </div>
        </>
      );
      break;
    case "problem":
      body = (
        <>
          <UploadHead title={TITLE} lead={LEAD} />
          <FileProblem
            copy={spreadsheetProblemCopy(slot.problem, slot.file)}
            onDropFile={a.uploadSpreadsheet}
            onPrimary={() => {
              if (slot.problem === "readFailed") a.uploadSpreadsheet(slot.file);
              else if (slot.problem === "looksLikeTemplate") a.keepAsTemplate();
              else choose();
            }}
            onSecondary={slot.problem === "tooLarge" ? () => router.push("/plans") : choose}
          />
        </>
      );
      break;
  }

  const fileName = slot.status === "ready" ? slot.data.file.name : "";

  return (
    <AppFrame>
      <AppHeader step="spreadsheet" />
      <PageScroll>
        <main className="df-wrap">{body}</main>
      </PageScroll>
      {slot.status === "pickSheet" ? (
        <AppFooter primaryEnabled={!!slot.selectedId} onPrimary={a.useSelectedSheet} />
      ) : (
        <AppFooter primaryEnabled={slot.status === "ready"} onPrimary={() => nav.goTo("template")} />
      )}
      <HiddenFileInput ref={fileInput} accept={SPREADSHEET_ACCEPT} onFile={a.uploadSpreadsheet} label="Choose a spreadsheet" />
      <ProjectToast />

      {slot.status === "ready" && (
        <>
          <HeaderRowDialog
            open={dialog?.kind === "headerRow"}
            sheet={slot.data}
            onOpenChange={(o) => !o && a.closeDialog()}
            onUse={(row) => void a.setHeaderRow(row)}
          />
          <ReplaceDialog
            open={dialog?.kind === "replace" && dialog.target === "spreadsheet"}
            target="spreadsheet"
            fileName={fileName}
            resetsMatches={matchStarted}
            onOpenChange={(o) => !o && a.closeDialog()}
            onConfirm={() => {
              a.closeDialog();
              choose();
            }}
          />
          <RemoveDialog
            open={dialog?.kind === "remove" && dialog.target === "spreadsheet"}
            target="spreadsheet"
            fileName={fileName}
            resetsMatches={matchStarted}
            onOpenChange={(o) => !o && a.closeDialog()}
            onConfirm={a.removeSpreadsheet}
          />
        </>
      )}
    </AppFrame>
  );
}

export function PrivacyLine({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 text-[13px] leading-[18px] text-text-2">
      <ShieldCheck size={14} strokeWidth={1.8} className="text-leaf" aria-hidden />
      {children}
    </div>
  );
}

function SpreadsheetFound({ sheet, onChangeHeader }: { sheet: Spreadsheet; onChangeHeader: () => void }) {
  const empty = sheet.emptyRowNumbers;
  return (
    <div className="df-card flex flex-col gap-4 p-6">
      <ul className="df-checklist">
        <FoundItem>
          <b>{sheet.rows.length}</b> rows found
        </FoundItem>
        <FoundItem>
          <span className="flex flex-1 items-center justify-between gap-3">
            <span>
              <b>{sheet.columns.length}</b> columns found
              <span className="text-text-2"> · names in row {sheet.headerRow}</span>
            </span>
            <TextButton onClick={onChangeHeader}>Change</TextButton>
          </span>
        </FoundItem>
      </ul>
      {empty.length > 0 && (
        <div className="df-warnbar">
          <span className="df-warnbar__dot" aria-hidden>
            !
          </span>
          <span className="flex-1">
            <b>{empty.length}</b> empty {empty.length === 1 ? "row" : "rows"}, we&apos;ll skip {empty.length === 1 ? "it" : "them"}
          </span>
          <Popover>
            <PopoverTrigger asChild>
              <TextButton>View rows</TextButton>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[260px] gap-2.5 p-4">
              <strong className="text-[14px] font-bold">Empty rows</strong>
              <span className="text-[14px] text-text-2">
                {empty.length === 1 ? "Row" : "Rows"} {empty.join(" and ")} {empty.length === 1 ? "has" : "have"} nothing in
                {empty.length === 1 ? " it" : " them"}, so no documents will be made for {empty.length === 1 ? "it" : "them"}.
              </span>
            </PopoverContent>
          </Popover>
        </div>
      )}
    </div>
  );
}
