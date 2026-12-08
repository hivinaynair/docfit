"use client";

import type { ReactNode } from "react";
import { Check, FileArchive, Lock, X } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "cn";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ExportSlot } from "@/lib/project/store";
import { namingOptions } from "@/lib/project/naming";
import type { Column, ExportFormat } from "@/lib/project/types";
import { DoneMark, DownloadMark, FileMark, PrinterMark } from "./icons";

const FORMATS: { id: ExportFormat; label: string; hint: string; icon: ReactNode }[] = [
  { id: "pdf", label: "PDF", hint: "Ready to share", icon: <FileMark /> },
  { id: "word", label: "Word", hint: "Edit it later", icon: <FileMark lines /> },
  { id: "zip", label: "Separate PDFs", hint: "One file each", icon: <FileArchive size={20} strokeWidth={2} aria-hidden /> },
  { id: "print", label: "Print", hint: "Send to printer", icon: <PrinterMark /> },
];

const NOUN: Record<ExportFormat, string> = { pdf: "PDF", word: "Word file", zip: "PDFs", print: "documents" };
/** "Your PDF is…", "Your PDFs are…". */
const PLURAL: Record<ExportFormat, boolean> = { pdf: false, word: false, zip: true, print: true };

/** Export: pick a format → making → done (ExportPick / ExportMaking / ExportDone boards). */
export function ExportDialog({
  slot,
  documentCount,
  columns,
  sampleRow,
  onChange,
  onStart,
  onAgain,
  onRetry,
  onAskLeave,
  onLeave,
  onClose,
}: {
  slot: ExportSlot;
  documentCount: number;
  columns: Column[];
  sampleRow: Record<string, string> | undefined;
  onChange: (patch: Partial<{ format: ExportFormat; fileName: string; nameBy: string[] }>) => void;
  onStart: () => void;
  onAgain: () => void;
  onRetry: () => void;
  /** While the file is being made, Esc asks before leaving instead of closing. */
  onAskLeave: (on: boolean) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const open = slot.status !== "closed";
  const dismiss = () => {
    if (slot.status === "making") onAskLeave(!slot.askLeave);
    else onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && dismiss()}>
      <DialogContent
        aria-describedby={undefined}
        className={slot.status === "pick" ? "max-w-[640px]" : undefined}
        onOpenAutoFocus={(e) => {
          // Start on the chosen format, not the close button.
          const checked = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[role="radio"][data-state="checked"]');
          if (checked) {
            e.preventDefault();
            checked.focus();
          }
        }}
        // While it is being made a stray click outside does nothing; Esc asks whether to leave (PrevLeave board).
        onInteractOutside={(e) => slot.status === "making" && e.preventDefault()}
      >
        {slot.status === "pick" && (
          <PickFormat
            slot={slot}
            documentCount={documentCount}
            columns={columns}
            sampleRow={sampleRow}
            onChange={onChange}
            onStart={onStart}
            onClose={onClose}
          />
        )}
        {slot.status === "making" && slot.askLeave && (
          <>
            <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-[#FDF0D8] text-[#b26a00]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 7v6M12 16.5v.5" />
              </svg>
            </span>
            <div className="flex flex-col gap-2">
              <DialogTitle>Leave this page?</DialogTitle>
              <DialogDescription>Your work will be saved as a draft.</DialogDescription>
            </div>
            <DialogFooter>
              <Button variant="primary" onClick={onLeave}>
                Leave
              </Button>
              <Button variant="secondary" onClick={() => onAskLeave(false)}>
                Cancel
              </Button>
            </DialogFooter>
          </>
        )}
        {slot.status === "making" && !slot.askLeave && (
          <>
            <DialogTitle>
              {slot.format === "print" ? "Getting your documents ready to print" : `Making your ${NOUN[slot.format]}`}
            </DialogTitle>
            <Progress value={slot.progress} aria-label="Progress" className="max-w-[420px]" />
            <DialogDescription className="text-[13px] leading-[18px] text-text-muted">
              This takes a few seconds.
            </DialogDescription>
          </>
        )}
        {slot.status === "limit" && (
          <>
            <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-cobalt-subtle text-cobalt-deep">
              <Lock size={20} strokeWidth={2} />
            </span>
            <div className="flex flex-col gap-2">
              <DialogTitle>You&apos;ve used this month&apos;s free downloads</DialogTitle>
              <DialogDescription>
                The free plan includes {slot.limit} {slot.limit === 1 ? "download" : "downloads"} a month. Your documents are saved, and
                you can download them again next month.
              </DialogDescription>
            </div>
            <DialogFooter>
              <Button variant="primary" onClick={onClose}>
                Back to my documents
              </Button>
            </DialogFooter>
          </>
        )}
        {slot.status === "failed" && (
          <>
            <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-[#fde6e6] text-issue">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 7v6M12 16.5v.5" />
              </svg>
            </span>
            <div className="flex flex-col gap-2">
              <DialogTitle>We couldn&apos;t finish your documents</DialogTitle>
              <DialogDescription>Nothing was saved. Try again.</DialogDescription>
            </div>
            <DialogFooter>
              <Button variant="primary" onClick={onRetry}>
                Try again
              </Button>
              <Button variant="secondary" onClick={onClose}>
                Back to review
              </Button>
            </DialogFooter>
          </>
        )}
        {slot.status === "done" && (
          <>
            <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-leaf text-white">
              <DoneMark />
            </span>
            <div className="flex flex-col gap-2">
              <DialogTitle>{`Your ${NOUN[slot.format]} ${PLURAL[slot.format] ? "are" : "is"} downloaded`}</DialogTitle>
              <DialogDescription>
                <strong className="font-semibold text-navy">{slot.fileName}</strong> is in your downloads.
              </DialogDescription>
            </div>
            <DialogFooter>
              <Button variant="primary" onClick={onAgain}>
                <DownloadMark />
                Download again
              </Button>
              <Button variant="secondary" onClick={onClose}>
                Back to my documents
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PickFormat({
  slot,
  documentCount,
  columns,
  sampleRow,
  onChange,
  onStart,
  onClose,
}: {
  slot: Extract<ExportSlot, { status: "pick" }>;
  documentCount: number;
  columns: Column[];
  sampleRow: Record<string, string> | undefined;
  onChange: (patch: Partial<{ format: ExportFormat; fileName: string; nameBy: string[] }>) => void;
  onStart: () => void;
  onClose: () => void;
}) {
  const options = namingOptions(columns);
  const current = options.find((o) => o.ids.join() === slot.nameBy.join()) ?? options[0];
  const example = sampleRow && current ? `${current.ids.map((id) => sampleRow[id]).filter(Boolean).join(" ")}.pdf` : "";
  const subtitle =
    slot.format === "zip"
      ? `${documentCount} separate PDF files, saved together in one zipped folder.`
      : slot.format === "print"
        ? `Prints all ${documentCount} documents, one per page.`
        : `One file with all ${documentCount} documents.`;
  const action =
    slot.format === "print" ? "Print" : slot.format === "zip" ? "Download PDFs" : `Download ${FORMATS.find((f) => f.id === slot.format)?.label}`;

  return (
    <form
      className="flex flex-col gap-[18px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (slot.fileName.trim() || slot.format === "print") onStart();
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <DialogTitle>Export your documents</DialogTitle>
          <p className="text-[13px] leading-5" aria-live="polite">
            {subtitle}
          </p>
        </div>
        <IconButton aria-label="Close" className="-mt-2 -mr-2.5" onClick={onClose}>
          <X size={18} strokeWidth={1.8} aria-hidden />
        </IconButton>
      </div>
      <RadioGroupPrimitive.Root
        aria-label="Format"
        value={slot.format}
        onValueChange={(v) => onChange({ format: v as ExportFormat })}
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {FORMATS.map((f) => {
          const on = slot.format === f.id;
          return (
            <RadioGroupPrimitive.Item
              key={f.id}
              value={f.id}
              className={cn(
                "flex cursor-pointer flex-col items-stretch gap-1 rounded-lg border-none p-3.5 text-left",
                on ? "bg-cobalt-subtle" : "bg-white hover:bg-cloud"
              )}
              style={{ boxShadow: on ? "inset 0 0 0 1.5px var(--cobalt)" : "inset 0 0 0 1px var(--border-strong)" }}
            >
              <span className={cn("mb-2.5 flex items-center justify-between", on ? "text-cobalt-deep" : "text-text-2")}>
                {f.icon}
                {on ? (
                  <span aria-hidden className="inline-flex size-5 items-center justify-center rounded-full bg-cobalt text-white">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : (
                  <span aria-hidden className="box-border size-5 rounded-full border-[1.5px] border-border-input" />
                )}
              </span>
              <strong className="text-[14px] leading-5 font-bold text-text">{f.label}</strong>
              <span className="text-[13px] leading-[18px] text-text-2">{f.hint}</span>
            </RadioGroupPrimitive.Item>
          );
        })}
      </RadioGroupPrimitive.Root>
      {slot.format !== "print" && (
        <label className="df-field">
          {slot.format === "zip" ? "Folder name" : "File name"}
          <Input value={slot.fileName} onChange={(e) => onChange({ fileName: e.target.value })} />
        </label>
      )}
      {slot.format === "zip" && current && (
        <div className="df-field">
          <span id="name-by">Name each file by</span>
          <Select value={current.ids.join()} onValueChange={(v) => onChange({ nameBy: v.split(",") })}>
            <SelectTrigger aria-labelledby="name-by" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.ids.join()} value={o.ids.join()}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {example && (
            <span className="text-[13px] font-normal text-text-2">
              For example: <strong className="font-semibold text-text">{example}</strong>
            </span>
          )}
        </div>
      )}
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={slot.format !== "print" && !slot.fileName.trim()}>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}
