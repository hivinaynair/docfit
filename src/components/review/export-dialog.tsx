"use client";

import { Check, Download, FileArchive, FilePenLine, FileText, Lock, Printer, X } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "cn";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ExportSlot } from "@/lib/project/store";
import type { Column, ExportFormat } from "@/lib/project/types";

const FORMATS: { id: ExportFormat; label: string; hint: string; icon: typeof FileText }[] = [
  { id: "pdf", label: "PDF", hint: "Ready to share", icon: FileText },
  { id: "word", label: "Word", hint: "Edit it later", icon: FilePenLine },
  { id: "zip", label: "Separate PDFs", hint: "One file each", icon: FileArchive },
  { id: "print", label: "Print", hint: "Send to printer", icon: Printer },
];

const NOUN: Record<ExportFormat, string> = { pdf: "PDF", word: "Word file", zip: "PDFs", print: "documents" };

/** Ways to name each file in the ZIP, as column-id lists. */
function namingOptions(columns: Column[]) {
  const has = (id: string) => columns.some((c) => c.id === id);
  const name = (ids: string[]) => ids.map((id) => columns.find((c) => c.id === id)?.name ?? id);
  const opts: { ids: string[]; label: string }[] = [];
  const add = (ids: string[], label?: string) => {
    if (ids.every(has)) opts.push({ ids, label: label ?? name(ids).join(" + ") });
  };
  add(["roll", "first", "last"], "Roll no. + Name");
  add(["first", "last"], "Name");
  add(["roll"]);
  add(["hallTicket", "first", "last"], "Hall ticket no. + Name");
  add(["hallTicket"]);
  if (!opts.length) {
    // Real spreadsheets: guess from column names.
    const roll = columns.find((c) => /roll|admission|hall\s*ticket|reg(istration)?\b|\bid\b|\bno\.?$/i.test(c.name));
    const names = columns.filter((c) => /name/i.test(c.name) && !/father|mother|parent|guardian|school|teacher/i.test(c.name)).slice(0, 2);
    const ids = (cols: (Column | undefined)[]) => cols.filter((c): c is Column => !!c).map((c) => c.id);
    if (roll && names.length) add([roll.id, ...ids(names)], `${roll.name} + ${names.map((c) => c.name).join(" + ")}`);
    if (names.length) add(ids(names));
    if (roll) add([roll.id]);
    for (const c of columns.slice(0, 8)) if (!opts.some((o) => o.ids.join() === c.id)) add([c.id]);
  }
  return opts;
}

/** Export: pick a format → making → done (ExportPick / ExportMaking / ExportDone boards). */
export function ExportDialog({
  slot,
  documentCount,
  columns,
  sampleRow,
  onChange,
  onStart,
  onAgain,
  onClose,
}: {
  slot: ExportSlot;
  documentCount: number;
  columns: Column[];
  sampleRow: Record<string, string> | undefined;
  onChange: (patch: Partial<{ format: ExportFormat; fileName: string; nameBy: string[] }>) => void;
  onStart: () => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const open = slot.status !== "closed";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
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
        onInteractOutside={(e) => slot.status === "making" && e.preventDefault()}
        onEscapeKeyDown={(e) => slot.status === "making" && e.preventDefault()}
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
        {slot.status === "making" && (
          <>
            <DialogTitle>
              {slot.format === "print" ? "Getting your documents ready to print" : `Making your ${NOUN[slot.format]}`}
            </DialogTitle>
            <Progress value={slot.progress} aria-label="Progress" />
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
        {slot.status === "done" && (
          <>
            <span aria-hidden className="inline-flex size-10 items-center justify-center rounded-full bg-leaf text-white">
              <Check size={22} strokeWidth={3} />
            </span>
            <div className="flex flex-col gap-2">
              <DialogTitle>Your {NOUN[slot.format]} is downloaded</DialogTitle>
              <DialogDescription>
                <strong className="font-semibold text-navy">{slot.fileName}</strong> is in your downloads.
              </DialogDescription>
            </div>
            <DialogFooter>
              <Button variant="primary" onClick={onAgain}>
                <Download size={16} strokeWidth={2} aria-hidden />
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
          const Icon = f.icon;
          return (
            <RadioGroupPrimitive.Item
              key={f.id}
              value={f.id}
              className={cn(
                "flex cursor-pointer flex-col items-stretch gap-1 rounded-lg border-none p-3.5 text-left",
                on ? "bg-cobalt-subtle shadow-[inset_0_0_0_1.5px_var(--cobalt)]" : "bg-white shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-cloud"
              )}
            >
              <span className={cn("mb-2.5 flex items-center justify-between", on ? "text-cobalt-deep" : "text-text-2")}>
                <Icon size={20} strokeWidth={2} aria-hidden />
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
