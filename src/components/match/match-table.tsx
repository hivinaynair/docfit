"use client";

import { ArrowLeft, Ban, Check, ChevronDown, Plus, Trash } from "lucide-react";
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
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActions, useProject } from "@/lib/project/context";
import { columnName, matchStatus, sourceLabel } from "@/lib/project/derive";
import type { Column, Match, Place } from "@/lib/project/types";

/** Status mark · place · arrow · column picker · approve · delete. */
const GRID = "grid grid-cols-[24px_minmax(0,1fr)_24px_minmax(0,1.4fr)_36px_32px] gap-3 pr-4 pl-5";

/** Picker rows sit 2px apart, like the design's listbox. */
const ITEMS = "**:[[cmdk-group-items]]:flex **:[[cmdk-group-items]]:flex-col **:[[cmdk-group-items]]:gap-0.5";

/** "Review what we found" table (MatchScreen state=review/picker/nofit/done). */
export function MatchTable({ places, columns, matches }: { places: Place[]; columns: Column[]; matches: Match[] }) {
  const missing = places.filter((p) => !matches.some((m) => m.placeId === p.id));
  const flagged = matches.some((m) => matchStatus(m) !== "matched");
  return (
    <main className="df-wrap !max-w-[880px]">
      <div className="df-head">
        <h1>Match fields</h1>
        <p>
          {flagged
            ? "Check the highlighted matches."
            : "We matched your spreadsheet to your template. Check that each one looks right."}
        </p>
      </div>
      <section aria-label="Matches" className="df-card flex flex-col overflow-hidden">
        <div
          className={cn(GRID, "border-b border-border py-2.5 text-[13px] leading-[18px] font-semibold text-text-muted")}
          role="presentation"
        >
          <span />
          <span>In your template</span>
          <span />
          <span>From your spreadsheet</span>
          <span />
          <span />
        </div>
        <ul className="m-0 list-none p-0">
          {matches.map((m) => {
            const place = places.find((p) => p.id === m.placeId);
            return place ? <MatchRow key={m.placeId} place={place} match={m} columns={columns} /> : null;
          })}
        </ul>
        <div className="px-5 py-2.5">
          <AddMatch missing={missing} />
        </div>
      </section>
    </main>
  );
}

function MatchRow({ place, match, columns }: { place: Place; match: Match; columns: Column[] }) {
  const a = useActions();
  const pickerOpen = useProject((s) => s.matchUi.pickerFor === place.id);
  const status = matchStatus(match);
  const label = sourceLabel(match.source, columns);

  return (
    <li
      className={cn(
        GRID,
        "box-border min-h-12 items-center border-b border-border py-1.5",
        status === "unsure" && "bg-check-subtle"
      )}
    >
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
        <Badge variant="error" role="img" aria-label="Empty" className="text-[15px]">
          –
        </Badge>
      )}
      <strong className="truncate text-[14px] leading-5 font-semibold text-text">{place.label}</strong>
      <ArrowLeft size={16} strokeWidth={1.8} className="text-text-disabled" aria-hidden />
      <Popover open={pickerOpen} onOpenChange={(o) => !o && a.setPicker(null)}>
        <PopoverAnchor asChild>
          <div className="relative min-w-0">
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`${place.label}: ${label}. Change`}
                onClick={() => a.setPicker(pickerOpen ? null : place.id)}
                className={cn(
                  "box-border flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[10px] bg-white px-3 text-left text-[14px] leading-5",
                  status === "empty" ? "text-text-2" : "text-text",
                  pickerOpen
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
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-(--radix-popover-trigger-width) min-w-[280px] rounded-xl p-2"
        >
          <ColumnPicker place={place} match={match} columns={columns} />
        </PopoverContent>
      </Popover>
      {status === "unsure" ? (
        <IconButton
          aria-label={`Confirm match for ${place.label}`}
          title="Approve this match"
          className="size-9 border border-border-strong bg-white text-navy shadow-[0_1px_2px_rgba(20,33,61,.08)]"
          onClick={() => a.confirmMatch(place.id)}
        >
          <Check size={16} strokeWidth={2.2} aria-hidden />
        </IconButton>
      ) : (
        <span />
      )}
      <IconButton aria-label={`Delete match for ${place.label}`} className="size-8 rounded-sm" onClick={() => a.deleteMatch(place.id)}>
        <Trash size={16} strokeWidth={1.6} aria-hidden />
      </IconButton>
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
        <CommandGroup className={cn(ITEMS, "df-scroll max-h-[208px] overflow-y-auto p-0")}>
          {columns.map((c) => {
            const on = c.id === selected;
            return (
              <CommandItem
                key={c.id}
                value={c.name}
                onSelect={() => a.setMatchSource(place.id, { kind: "column", columnId: c.id })}
                className={cn(
                  "rounded-sm",
                  on && "bg-cobalt-subtle font-semibold text-cobalt-deep data-selected:bg-cobalt-subtle"
                )}
                aria-current={on ? "true" : undefined}
              >
                <span>
                  {c.name}
                  {c.fixed && <span className="font-normal text-text-muted"> · above the table</span>}
                </span>
                {on && <Check size={16} strokeWidth={2.2} aria-hidden />}
              </CommandItem>
            );
          })}
        </CommandGroup>
        <CommandSeparator className="mx-0 my-2" />
        <CommandGroup className={cn(ITEMS, "p-0")} forceMount>
          <CommandItem
            value="__join"
            forceMount
            className="justify-start gap-2.5 rounded-sm font-semibold text-navy"
            onSelect={() => {
              a.setPicker(null);
              a.openDialog({ kind: "join", placeId: place.id });
            }}
          >
            <Plus size={16} strokeWidth={2} aria-hidden />
            Join two or more columns
          </CommandItem>
          <CommandItem
            value="__same"
            forceMount
            className="justify-start gap-2.5 rounded-sm font-semibold text-navy"
            onSelect={() => a.setSameText(place.id)}
          >
            <svg
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
            Use the same text on every copy
          </CommandItem>
          <CommandItem
            value="__blank"
            forceMount
            className={cn(
              "justify-start gap-2.5 rounded-sm font-semibold text-navy",
              match.source.kind === "blank" && "bg-cobalt-subtle text-cobalt-deep data-selected:bg-cobalt-subtle"
            )}
            aria-current={match.source.kind === "blank" ? "true" : undefined}
            onSelect={() => a.setMatchSource(place.id, { kind: "blank" })}
          >
            <Ban size={16} strokeWidth={2} aria-hidden />
            Leave this field blank
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

function AddMatch({ missing }: { missing: Place[] }) {
  const a = useActions();
  const open = useProject((s) => s.matchUi.addOpen);
  return (
    <Popover open={open} onOpenChange={a.setAddOpen}>
      <PopoverTrigger asChild>
        <Button variant="dashed" className="border-border-input">
          <Plus size={15} strokeWidth={2} aria-hidden />
          Add a match
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-[280px] rounded-xl p-2">
        {missing.length ? (
          <>
            <span className="px-3 py-2 text-[13px] font-semibold text-text-2">Places without a match</span>
            {missing.map((p) => (
              <button
                key={p.id}
                type="button"
                className="flex min-h-10 items-center rounded-sm border-none bg-white px-3 text-left text-[14px] leading-5 text-text hover:bg-cloud"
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
