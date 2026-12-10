"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { AppFooter } from "@/components/shell/app-footer";
import { AppFrame, PageScroll } from "@/components/shell/app-frame";
import { AppHeader } from "@/components/shell/app-header";
import { ProjectToast } from "@/components/shell/toast";
import { Button, TextButton } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReplaceDialog } from "@/components/upload/confirm-dialogs";
import { Dropzone } from "@/components/upload/dropzone";
import { FileCard } from "@/components/upload/file-card";
import { HiddenFileInput } from "@/components/upload/file-input";
import { FileProblem } from "@/components/upload/file-problem";
import { HeaderRowDialog } from "@/components/upload/header-row-dialog";
import { FlaskIcon, ShieldIcon, SpreadsheetIllustration } from "@/components/upload/illustrations";
import { PickSheet } from "@/components/upload/pick-sheet";
import { FoundItem, ReadingCard } from "@/components/upload/reading-card";
import { useActions, useProject, useProjectNav } from "@/lib/project/context";
import { spreadsheetProblemCopy } from "@/lib/project/copy";
import { SPREADSHEET_ACCEPT, formatSize } from "@/lib/project/files";
import type { Spreadsheet } from "@/lib/project/types";

const READING_STAGES = ["File opened", "Reading rows", "Finding columns", "Checking for empty rows"];

/** Step title; the problem boards show the title alone, with no line under it. */
/** Step title and lead. `done`: the file is in, so the title gets the lime tick. */
export function UploadHead({ title, lead, done }: { title: string; lead?: React.ReactNode; done?: boolean }) {
  return (
    <div className="df-head">
      {done ? (
        <div className="df-head__done">
          <span aria-hidden>
            <Check size={16} strokeWidth={3} />
          </span>
          <h1>{title}</h1>
        </div>
      ) : (
        <h1>{title}</h1>
      )}
      {lead != null && <p>{lead}</p>}
    </div>
  );
}

const TITLE = "Add spreadsheet";
const LEAD = "Add the file with the information you want to put into your template.";

export function SpreadsheetStep() {
  const slot = useProject((s) => s.spreadsheet);
  const dialog = useProject((s) => s.dialog);
  const matchStarted = useProject((s) => s.match.status !== "idle");
  const firstFile = useProject((s) => s.firstFile);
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
          {/* Only for someone who has not got a file going yet. */}
          {firstFile && (
            <div className="flex items-center gap-3.5 rounded-[14px] border border-border bg-white px-4 py-3">
              <span className="df-ok df-ok--sq">
                <FlaskIcon />
              </span>
              <span className="flex flex-1 flex-col">
                <strong className="text-[15px] leading-[22px] font-semibold text-navy">No file handy?</strong>
                <span className="text-[14px] leading-5 text-text-2">Try Docfit with a sample spreadsheet and a sample template.</span>
              </span>
              <Button variant="secondary" onClick={a.trySample}>
                Try a sample
              </Button>
            </div>
          )}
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
          <UploadHead done title="Spreadsheet added" lead="Next, add your template." />
          <div className="flex w-full flex-col gap-4">
            <FileCard
              name={slot.data.file.name}
              meta={`${formatSize(slot.data.file.size)} · ${slot.data.sheetName}`}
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
          <UploadHead title={TITLE} />
          <FileProblem
            copy={spreadsheetProblemCopy(slot.problem, slot.file)}
            onDropFile={a.uploadSpreadsheet}
            onPrimary={() => {
              if (slot.problem === "readFailed" || slot.problem === "serverFailed") a.uploadSpreadsheet(slot.file);
              else if (slot.problem === "looksLikeTemplate") a.keepAsTemplate();
              else choose();
            }}
            onSecondary={slot.problem === "tooLarge" ? () => router.push("/plans") : choose}
            keptName={slot.kept}
            onKeep={a.resetSpreadsheet}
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
      {/* No footer while reading or on a problem: there is nothing to continue with or go back to. */}
      {slot.status === "pickSheet" ? (
        <AppFooter primaryEnabled={!!slot.selectedId} onPrimary={a.useSelectedSheet} />
      ) : slot.status === "empty" || slot.status === "ready" ? (
        <AppFooter primaryEnabled={slot.status === "ready"} onPrimary={() => nav.goTo("template")} />
      ) : null}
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
        </>
      )}
    </AppFrame>
  );
}

function PrivacyLine({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 text-[13px] leading-[18px] text-text-2">
      <ShieldIcon className="text-leaf" />
      {children}
    </div>
  );
}

function SpreadsheetFound({ sheet, onChangeHeader }: { sheet: Spreadsheet; onChangeHeader: () => void }) {
  const empty = sheet.emptyRowNumbers;
  const hidden = (sheet.skippedRows ?? []).filter((r) => r.reason === "hidden").map((r) => r.row);
  const totals = (sheet.skippedRows ?? []).filter((r) => r.reason === "total").map((r) => r.row);
  const fixed = sheet.columns.filter((c) => c.fixed);
  const shown = fixed.slice(0, 3).map((c) => c.name);
  return (
    <div className="df-card flex flex-col gap-4 p-6">
      <ul className="df-checklist">
        <FoundItem>
          <b>{sheet.rows.length}</b> {sheet.rows.length === 1 ? "record" : "records"} found
        </FoundItem>
        <FoundItem>
          <span className="flex flex-1 items-center justify-between gap-3">
            <span>
              <b>{sheet.columns.length - fixed.length}</b> columns found
              <span className="text-text-2"> · names in row {sheet.headerRow}</span>
            </span>
            <TextButton onClick={onChangeHeader}>Change</TextButton>
          </span>
        </FoundItem>
        {fixed.length > 0 && (
          <FoundItem>
            <b>{fixed.length}</b> {fixed.length === 1 ? "detail" : "details"} found above the table
            <span className="text-text-2">
              {" "}
              · {shown.join(", ")}
              {fixed.length > shown.length && ` and ${fixed.length - shown.length} more`}
            </span>
          </FoundItem>
        )}
      </ul>
      {empty.length > 0 && (
        <SkippedBar
          label={<><b>{empty.length}</b> empty {one(empty) ? "row" : "rows"}, we&apos;ll skip {one(empty) ? "it" : "them"}</>}
          title="Empty rows"
        >
          {rowList(empty)} {one(empty) ? "has" : "have"} nothing in {one(empty) ? "it" : "them"}, so no documents will be made
          for {one(empty) ? "it" : "them"}.
        </SkippedBar>
      )}
      {hidden.length > 0 && (
        <SkippedBar
          label={<><b>{hidden.length}</b> hidden {one(hidden) ? "row" : "rows"}, we&apos;ll skip {one(hidden) ? "it" : "them"}</>}
          title="Hidden rows"
        >
          {rowList(hidden)} {one(hidden) ? "is" : "are"} hidden in your spreadsheet, so no documents will be made for{" "}
          {one(hidden) ? "it" : "them"}. To include {one(hidden) ? "it" : "them"}, unhide {one(hidden) ? "it" : "them"} and
          add the file again.
        </SkippedBar>
      )}
      {totals.length > 0 && (
        <SkippedBar
          label={<><b>{totals.length}</b> {one(totals) ? "row isn't a student" : "rows aren't students"}, we&apos;ll skip {one(totals) ? "it" : "them"}</>}
          title="Rows under your list"
        >
          {rowList(totals)} {one(totals) ? "looks like a total or signature line" : "look like total or signature lines"}, so no
          documents will be made for {one(totals) ? "it" : "them"}.
        </SkippedBar>
      )}
    </div>
  );
}

const one = (rows: number[]) => rows.length === 1;
const LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
/** "Row 4" / "Rows 4, 9 and 12" */
const rowList = (rows: number[]) => `${one(rows) ? "Row" : "Rows"} ${LIST.format(rows.map(String))}`;

/** Amber bar for rows we leave out, with the row numbers behind "View rows". */
function SkippedBar({ label, title, children }: { label: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="df-warnbar">
      <span className="df-warnbar__dot" aria-hidden>
        !
      </span>
      <span className="flex-1">{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <TextButton>View rows</TextButton>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[260px] gap-2.5 p-4">
          <strong className="text-[14px] font-bold">{title}</strong>
          <span className="text-[14px] text-text-2">{children}</span>
        </PopoverContent>
      </Popover>
    </div>
  );
}
