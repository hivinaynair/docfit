"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveValue } from "@/lib/project/derive";
import type { Column, JoinSeparator, Match, Place } from "@/lib/project/types";

/** "Join columns for Full name" (MatchScreen state=join). */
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
      <DialogContent aria-describedby="join-desc">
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
      <DialogTitle>Join columns for {place.label}</DialogTitle>
      <DialogDescription id="join-desc" className="sr-only">
        Pick the columns to put together, in order.
      </DialogDescription>
      <div className="flex flex-wrap items-center gap-2.5">
        {ids.map((id, i) => (
          <span key={i} className="flex items-center gap-2.5">
            {i > 0 && (
              <span aria-hidden className="font-semibold text-text-2">
                +
              </span>
            )}
            <span className="flex items-center gap-1">
              <Select value={id || undefined} onValueChange={(v) => setIds(ids.map((x, j) => (j === i ? v : x)))}>
                <SelectTrigger aria-label={`Column ${i + 1}`} className="h-10 w-auto min-w-[150px]">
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
                  className="size-8"
                  onClick={() => setIds(ids.filter((_, j) => j !== i))}
                >
                  <X size={14} strokeWidth={2} aria-hidden />
                </IconButton>
              )}
            </span>
          </span>
        ))}
        {ids.length < 4 && (
          <Button variant="dashed" size="sm" className="h-10" onClick={() => setIds([...ids, ""])}>
            <Plus size={14} strokeWidth={2} aria-hidden />
            Add column
          </Button>
        )}
      </div>
      <fieldset className="m-0 flex flex-col gap-2.5 border-none p-0">
        <legend className="mb-2.5 p-0 text-[13px] font-semibold text-text-2">Put between columns</legend>
        <RadioGroup
          value={sep}
          onValueChange={(v) => setSep(v as JoinSeparator)}
          className="flex-row gap-6"
          aria-label="Put between columns"
        >
          {(["space", "comma"] as const).map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 text-[14px] text-text">
              <RadioGroupItem value={v} />
              {v === "space" ? "Space" : "Comma"}
            </label>
          ))}
        </RadioGroup>
      </fieldset>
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

/** Confirm shown when continuing with matches that are unsure or empty. */
export function ContinueMatchDialog({
  open,
  emptyPlaces,
  unsurePlaces,
  onOpenChange,
  onContinue,
}: {
  open: boolean;
  emptyPlaces: string[];
  unsurePlaces: string[];
  onOpenChange: (open: boolean) => void;
  onContinue: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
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
                    <li key={p} className="df-tag list-none">
                      {p}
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
                    <li key={p} className="df-tag list-none">
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <span>You can come back and change them later.</span>
          </div>
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back and check</AlertDialogCancel>
          <AlertDialogAction onClick={onContinue}>Continue anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
