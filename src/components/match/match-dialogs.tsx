"use client";

import { Fragment, useState } from "react";
import { X } from "lucide-react";
import { cn } from "cn";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, IconButton, TextButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveValue } from "@/lib/project/derive";
import type { Column, JoinSeparator, Match, Place } from "@/lib/project/types";

/** Title row shares its line with the 40px close button (top-right), as in the design. */
const TITLE = "min-h-8 pr-[42px]";

/** "Put between columns" chips. */
const SEPARATORS: { value: JoinSeparator; label: string }[] = [
  { value: "space", label: "Space" },
  { value: "comma", label: "Comma" },
  { value: "none", label: "Nothing" },
];

/** "Join columns for Full name" (MapJoin board). */
export function JoinDialog({
  open,
  place,
  match,
  columns,
  sampleRow,
  onOpenChange,
  onJoin,
}: {
  open: boolean;
  place: Place | undefined;
  match: Match | undefined;
  columns: Column[];
  sampleRow: Record<string, string> | undefined;
  onOpenChange: (open: boolean) => void;
  onJoin: (columnIds: string[], separator: JoinSeparator) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="join-desc" className="max-w-[560px]" showCloseButton>
        {place && (
          <JoinForm
            key={place.id}
            place={place}
            match={match}
            columns={columns}
            sampleRow={sampleRow}
            onCancel={() => onOpenChange(false)}
            onJoin={onJoin}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function JoinForm({
  place,
  match,
  columns,
  sampleRow,
  onCancel,
  onJoin,
}: {
  place: Place;
  match: Match | undefined;
  columns: Column[];
  sampleRow: Record<string, string> | undefined;
  onCancel: () => void;
  onJoin: (columnIds: string[], separator: JoinSeparator) => void;
}) {
  const initial =
    match?.source.kind === "join"
      ? match.source.columnIds
      : match?.source.kind === "column"
        ? [match.source.columnId, ""]
        : ["", ""];
  const [ids, setIds] = useState<string[]>(initial);
  const [sep, setSep] = useState<JoinSeparator>(match?.source.kind === "join" ? match.source.separator : "space");
  const chosen = ids.filter(Boolean);
  const preview = sampleRow ? resolveValue({ kind: "join", columnIds: chosen, separator: sep }, sampleRow) : "";

  return (
    <>
      <DialogTitle className={TITLE}>Join columns for {place.label}</DialogTitle>
      <DialogDescription id="join-desc" className="sr-only">
        Pick the columns to put together, in order.
      </DialogDescription>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {ids.map((id, i) => (
            <Fragment key={i}>
              {i > 0 && (
                <span aria-hidden className="text-text-2">
                  +
                </span>
              )}
              <span className="flex min-w-[190px] flex-1 items-center gap-1">
                <Select value={id || undefined} onValueChange={(v) => setIds(ids.map((x, j) => (j === i ? v : x)))}>
                  <SelectTrigger aria-label={`Column ${i + 1}`} className="h-9 w-full min-w-0 flex-1">
                    <SelectValue placeholder="Choose a column" />
                  </SelectTrigger>
                  <SelectContent>
                    {columns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {ids.length > 2 && (
                  <IconButton
                    aria-label={`Remove column ${i + 1}`}
                    className="size-8 rounded-sm"
                    onClick={() => setIds(ids.filter((_, j) => j !== i))}
                  >
                    <X size={14} strokeWidth={2} aria-hidden />
                  </IconButton>
                )}
              </span>
            </Fragment>
          ))}
        </div>
        {ids.length < 4 && (
          <TextButton className="self-start" onClick={() => setIds([...ids, ""])}>
            + Add column
          </TextButton>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span id="join-sep" className="text-[13px] leading-[18px] font-semibold text-text-muted">
          Put between columns
        </span>
        <RadioGroupPrimitive.Root
          value={sep}
          onValueChange={(v) => setSep(v as JoinSeparator)}
          className="df-row justify-start"
          aria-labelledby="join-sep"
        >
          {SEPARATORS.map((o) => (
            <RadioGroupPrimitive.Item
              key={o.label}
              value={o.value}
              className={cn("df-chip", sep === o.value && "df-chip--selected")}
            >
              {o.label}
            </RadioGroupPrimitive.Item>
          ))}
        </RadioGroupPrimitive.Root>
      </div>
      {chosen.length >= 2 && preview && (
        <p className="m-0 rounded-md bg-cloud px-3 py-2.5 text-[13px] leading-[18px] text-text-2">
          First copy will show: <strong className="font-semibold text-text">{preview}</strong>
        </p>
      )}
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={chosen.length < 2} onClick={() => onJoin(chosen, sep)}>
          Join columns
        </Button>
      </DialogFooter>
    </>
  );
}

/** "Use the same text on every copy" (MapSameText board). */
export function SameTextDialog({
  open,
  place,
  match,
  onOpenChange,
  onUse,
}: {
  open: boolean;
  place: Place | undefined;
  match: Match | undefined;
  onOpenChange: (open: boolean) => void;
  onUse: (text: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} showCloseButton>
        {place && (
          <SameTextForm
            key={place.id}
            place={place}
            match={match}
            onCancel={() => onOpenChange(false)}
            onUse={onUse}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SameTextForm({
  place,
  match,
  onCancel,
  onUse,
}: {
  place: Place;
  match: Match | undefined;
  onCancel: () => void;
  onUse: (text: string) => void;
}) {
  const [text, setText] = useState(match?.source.kind === "text" ? match.source.text : "");
  return (
    <form
      className="flex flex-col gap-[18px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onUse(text.trim());
      }}
    >
      <DialogTitle className={TITLE}>Use the same text on every copy</DialogTitle>
      <label className="df-field">
        <span>Text for {place.label}</span>
        <Input
          autoFocus
          value={text}
          placeholder={`For example: ${place.id === "teacher" ? "Mrs. S. Deshpande" : "Grand Hall"}`}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={!text.trim()}>
          Use this text
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Confirm shown when continuing with matches that are unsure or empty. */
export function ContinueMatchDialog({
  open,
  emptyPlaces,
  unsurePlaces,
  onOpenChange,
  onContinue,
}: {
  open: boolean;
  /** By place: two places can share a label. */
  emptyPlaces: { id: string; label: string }[];
  unsurePlaces: { id: string; label: string }[];
  onOpenChange: (open: boolean) => void;
  onContinue: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>
            {emptyPlaces.length ? "Continue with empty places?" : "Continue without checking?"}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3">
              {emptyPlaces.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span>
                    {emptyPlaces.length === 1 ? "This place" : `These ${emptyPlaces.length} places`} will stay empty on
                    every copy:
                  </span>
                  <ul className="m-0 flex flex-wrap gap-2 p-0">
                    {emptyPlaces.map((p) => (
                      <li key={p.id} className="df-tag list-none">
                        {p.label}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {unsurePlaces.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span>
                    {unsurePlaces.length === 1 ? "This match hasn't" : `These ${unsurePlaces.length} matches haven't`} been
                    checked yet:
                  </span>
                  <ul className="m-0 flex flex-wrap gap-2 p-0">
                    {unsurePlaces.map((p) => (
                      <li key={p.id} className="df-tag list-none">
                        {p.label}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <span>You can come back and change them later.</span>
            </div>
          </AlertDialogDescription>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back and check</AlertDialogCancel>
          <AlertDialogAction onClick={onContinue}>Continue anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
