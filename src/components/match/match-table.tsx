"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronDown, Plus, Trash } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActions, useProject } from "@/lib/project/context";
import { columnName, matchStatus, sourceLabel } from "@/lib/project/derive";
import type { Column, Match, Place } from "@/lib/project/types";

const GRID = "grid grid-cols-[minmax(0,1fr)_32px_minmax(0,1.4fr)_40px] gap-3";

/** "Review what we found" table (MatchScreen state=review/picker/nofit/done). */
export function MatchTable({ places, columns, matches }: { places: Place[]; columns: Column[]; matches: Match[] }) {
  const missing = places.filter((p) => !matches.some((m) => m.placeId === p.id));
  return (
    <main className="mx-auto box-border flex max-w-[1000px] flex-col gap-6 px-8 pt-12 pb-16">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="df-title">Review what we found</h1>
        <p className="df-lead">We matched your spreadsheet to your template. Check that each one looks right.</p>
      </div>
      <section aria-label="Matches" className="flex flex-col rounded-xl border border-border bg-white shadow-xs">
        <div
          className={cn(GRID, "border-b border-border px-5 py-3 text-[13px] leading-[18px] font-semibold text-text-2")}
          role="presentation"
        >
          <span>From your template</span>
          <span />
          <span>From your spreadsheet</span>
          <span />
        </div>
        <ul className="m-0 list-none p-0">
          {matches.map((m) => {
            const place = places.find((p) => p.id === m.placeId);
            return place ? <MatchRow key={m.placeId} place={place} match={m} columns={columns} /> : null;
          })}
        </ul>
        <div className="px-5 py-3.5">
          <AddMatch missing={missing} />
        </div>
      </section>
    </main>
  );
}

function MatchRow({ place, match, columns }: { place: Place; match: Match; columns: Column[] }) {
  const a = useActions();
  const pickerOpen = useProject((s) => s.matchUi.pickerFor === place.id);
  const sameTextOpen = useProject((s) => s.matchUi.sameTextFor === place.id);
  const status = matchStatus(match);
  const focus = pickerOpen || sameTextOpen;
  const label = sourceLabel(match.source, columns);
  const help =
    status === "unsure" && match.source.kind === "column"
      ? `We matched "${place.label}" to your "${columnName(columns, match.source.columnId)}" column. Click the tick if that's right.`
      : status === "unsure"
        ? `We're not sure about "${place.label}". Click the tick if that's right.`
        : status === "empty"
          ? "We couldn't find this in your spreadsheet. Pick a column, or it will stay empty."
          : null;

  return (
    <li
      className={cn(
        "relative flex flex-col gap-2 border-b border-border px-5 py-3",
        status === "unsure" && !focus ? "bg-check-subtle" : "bg-white"
      )}
    >
      <div className={cn(GRID, "items-center")}>
        <span className="flex min-w-0 items-center gap-3">
          {status === "matched" && (
            <Badge variant="ok" role="img" aria-label="Matched">
              <Check size={13} strokeWidth={3} aria-hidden />
            </Badge>
          )}
          {status === "unsure" && (
            <Badge variant="warn" role="img" aria-label="To check">
              !
            </Badge>
          )}
          {status === "empty" && (
            <Badge variant="error" role="img" aria-label="Empty">
              –
            </Badge>
          )}
          <strong className="truncate text-[14px] font-semibold text-text">{place.label}</strong>
        </span>
        <ArrowLeft size={18} strokeWidth={1.8} className="text-text-disabled" aria-hidden />
        <span className="flex min-w-0 items-center gap-2">
          <Popover
            open={pickerOpen || sameTextOpen}
            onOpenChange={(o) => {
              if (!o) {
                a.setPicker(null);
                a.setSameText(null);
              }
            }}
          >
            <PopoverAnchor asChild>
              <span className="relative flex min-w-0 flex-1">
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${place.label}: ${label}. Change`}
                    onClick={() => a.setPicker(pickerOpen ? null : place.id)}
                    className={cn(
                      "box-border flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-md bg-white px-3 text-left text-[14px] leading-5",
                      status === "empty" ? "text-text-2" : "text-text",
                      focus
                        ? "border border-cobalt outline-2 outline-offset-0 outline-cobalt"
                        : status === "empty"
                          ? "border border-dashed border-border-strong"
                          : status === "unsure"
                            ? "border-[1.5px] border-check"
                            : "border border-border-input"
                    )}
                  >
                    <span className="truncate">{label}</span>
                    <ChevronDown size={14} strokeWidth={2} className="shrink-0 text-text-2" aria-hidden />
                  </button>
                </PopoverTrigger>
              </span>
            </PopoverAnchor>
            <PopoverContent
              align="start"
              sideOffset={4}
              className={cn("w-(--radix-popover-trigger-width) min-w-[280px]", sameTextOpen ? "gap-4 p-4" : "p-2")}
              onOpenAutoFocus={(e) => {
                if (!sameTextOpen) return;
                e.preventDefault();
              }}
            >
              {sameTextOpen ? (
                <SameTextForm place={place} match={match} />
              ) : (
                <ColumnPicker place={place} match={match} columns={columns} />
              )}
            </PopoverContent>
          </Popover>
          {status === "unsure" && (
            <IconButton
              aria-label={`Confirm match for ${place.label}`}
              className="border border-border-strong bg-white text-navy"
              onClick={() => a.confirmMatch(place.id)}
            >
              <Check size={18} strokeWidth={2.4} aria-hidden />
            </IconButton>
          )}
        </span>
        <IconButton aria-label={`Delete match for ${place.label}`} onClick={() => a.deleteMatch(place.id)}>
          <Trash size={18} strokeWidth={1.6} aria-hidden />
        </IconButton>
      </div>
      {help && <span className="pl-9 text-[13px] leading-[18px] text-text-2">{help}</span>}
    </li>
  );
}

/** Searchable column list with "Join…" and "Same text…" options. */
function ColumnPicker({ place, match, columns }: { place: Place; match: Match; columns: Column[] }) {
  const a = useActions();
  const selected = match.source.kind === "column" ? match.source.columnId : null;
  return (
    <Command
      label={`Choose a column for ${place.label}`}
      defaultValue={selected ? columnName(columns, selected) : undefined}
      filter={(value, search) => (value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}
    >
      <CommandInput placeholder="Search columns" aria-label="Search columns" />
      <CommandList className="max-h-none overflow-visible">
        <CommandEmpty>No columns match.</CommandEmpty>
        <CommandGroup className="df-scroll max-h-[200px] overflow-y-auto p-0">
          {columns.map((c) => {
            const on = c.id === selected;
            return (
              <CommandItem
                key={c.id}
                value={c.name}
                onSelect={() => a.setMatchSource(place.id, { kind: "column", columnId: c.id })}
                className={cn(on && "bg-cobalt-subtle text-cobalt-deep data-selected:bg-cobalt-subtle")}
                aria-current={on ? "true" : undefined}
              >
                {c.name}
                {on && <Check size={16} strokeWidth={2.4} aria-hidden />}
              </CommandItem>
            );
          })}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup className="p-0" forceMount>
          <CommandItem
            value="__join"
            forceMount
            className="font-semibold text-navy"
            onSelect={() => {
              a.setPicker(null);
              a.openDialog({ kind: "join", placeId: place.id });
            }}
          >
            Combine two or more columns
          </CommandItem>
          <CommandItem
            value="__same"
            forceMount
            className="font-semibold text-navy"
            onSelect={() => a.setSameText(place.id)}
          >
            Use the same text on every copy
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

function SameTextForm({ place, match }: { place: Place; match: Match }) {
  const a = useActions();
  const [text, setText] = useState(match.source.kind === "text" ? match.source.text : "");
  const submit = () => {
    if (text.trim()) a.setMatchSource(place.id, { kind: "text", text: text.trim() });
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="df-field">
        <span>Same text on every copy</span>
        <Input
          autoFocus
          value={text}
          placeholder={`For example: ${place.id === "teacher" ? "Mrs. S. Deshpande" : "Grand Hall"}`}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="df-row justify-end">
        <Button variant="secondary" size="sm" onClick={() => a.setSameText(null)}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" type="submit" disabled={!text.trim()}>
          Use this text
        </Button>
      </div>
    </form>
  );
}

function AddMatch({ missing }: { missing: Place[] }) {
  const a = useActions();
  const open = useProject((s) => s.matchUi.addOpen);
  return (
    <Popover open={open} onOpenChange={a.setAddOpen}>
      <PopoverTrigger asChild>
        <Button variant="dashed" size="sm">
          <Plus size={16} strokeWidth={2} aria-hidden />
          Add a match
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[280px] p-2">
        {missing.length ? (
          <>
            <span className="px-3 py-2 text-[13px] font-semibold text-text-2">Places without a match</span>
            {missing.map((p) => (
              <button
                key={p.id}
                type="button"
                className="flex min-h-10 items-center rounded-md border-none bg-white px-3 text-left text-[14px] text-text hover:bg-cloud"
                onClick={() => a.addMatch(p.id)}
              >
                {p.label}
              </button>
            ))}
          </>
        ) : (
          <span className="px-3 py-2 text-[14px] leading-5 text-text-2">
            Every place in your template already has a match.
          </span>
        )}
      </PopoverContent>
    </Popover>
  );
}
