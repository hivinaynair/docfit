"use client";

import { useRef } from "react";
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

export function UploadHead({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="df-head">
      <h1>{title}</h1>
      <p>{lead}</p>
    </div>
  );
}

export const SPREADSHEET_HEAD = {
  title: "Upload your spreadsheet",
  lead: "Upload an Excel or CSV file containing the information you'd like to populate in your document template.",
};

export function SpreadsheetStep() {
  const slot = useProject((s) => s.spreadsheet);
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
          <UploadHead {...SPREADSHEET_HEAD} />
          <Dropzone
            illustration={<SpreadsheetIllustration />}
            title="Drag & Drop your spreadsheet here"
            formats={["XLSX", "XLS", "CSV"]}
            accept={SPREADSHEET_ACCEPT}
            onFile={a.uploadSpreadsheet}
          />
          <div className="df-card flex items-center gap-4 px-6 py-[18px]">
            <span className="df-ok df-ok--sq">
              <FlaskConical size={20} strokeWidth={1.7} aria-hidden />
            </span>
            <div className="flex-1">
              <strong className="block text-[17px] leading-6 text-navy">No file handy?</strong>
              <span className="text-[15px] text-text-2">Try Docfit with a sample spreadsheet and a sample template.</span>
            </div>
            <Button variant="secondary" onClick={a.trySample}>
              Try a sample
            </Button>
          </div>
          <PrivacyLine>Your files stay private · No sign-in needed · Free for up to 20 pages</PrivacyLine>
        </>
      );
      break;
    case "reading":
      body = (
        <>
          <UploadHead title="Reading your spreadsheet" lead="This usually takes a few seconds." />
          <div className="w-full">
            <ReadingCard
              file={slot.file}
              stages={READING_STAGES}
              stage={slot.stage}
              fraction={slot.fraction}
              onCancel={a.cancelSpreadsheet}
            />
          </div>
        </>
      );
      break;
    case "pickSheet":
      body = null;
      break;
    case "ready":
      wrap = "max-w-[680px]";
      body = (
        <>
          <UploadHead title="Your spreadsheet is uploaded" lead="Here's what we found. Next, add your template." />
          <div className="flex w-full flex-col gap-5">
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
          <UploadHead {...SPREADSHEET_HEAD} />
          <FileProblem
            copy={spreadsheetProblemCopy(slot.problem, slot.file)}
            onDropFile={a.uploadSpreadsheet}
            onPrimary={() => {
              if (slot.problem === "readFailed") a.uploadSpreadsheet(slot.file);
              else if (slot.problem === "looksLikeTemplate") a.keepAsTemplate();
              else if (slot.problem === "tooLarge") a.showToast("Plans aren't available in this preview yet.");
              else choose();
            }}
            onSecondary={choose}
          />
        </>
      );
      break;
  }

  const fileName = slot.status === "ready" ? slot.data.file.name : "";

  return (
    <AppFrame>
      <AppHeader step="spreadsheet" />
      <PageScroll fade={slot.status === "pickSheet"}>
        {slot.status === "pickSheet" ? (
          <PickSheet
            file={slot.file}
            sheets={slot.sheets}
            selectedId={slot.selectedId}
            onSelect={a.selectSheet}
            onUse={a.useSelectedSheet}
            onChooseAnother={choose}
          />
        ) : (
          <main className={`df-wrap ${wrap}`}>{body}</main>
        )}
      </PageScroll>
      <AppFooter primaryEnabled={slot.status === "ready"} onPrimary={() => nav.goTo("template")} />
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
    <div className="flex items-center gap-2.5 text-[15px] text-text-2">
      <ShieldCheck size={16} strokeWidth={1.8} className="text-leaf" aria-hidden />
      {children}
    </div>
  );
}

function SpreadsheetFound({ sheet, onChangeHeader }: { sheet: Spreadsheet; onChangeHeader: () => void }) {
  const empty = sheet.emptyRowNumbers;
  return (
    <div className="df-card flex flex-col gap-3.5 p-7">
      <p className="df-label">What we found</p>
      <ul className="df-checklist">
        <FoundItem>File opened</FoundItem>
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
