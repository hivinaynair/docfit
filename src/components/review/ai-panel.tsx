"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { cn } from "cn";
import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parsePageList } from "@/lib/project/store";
import type { AiMessage, ApplyTo } from "@/lib/project/types";

export const AI_SUGGESTIONS = [
  "Make all names bold",
  "Fit long exam centre names in their space",
  'Change "Std" to "Class" everywhere',
];

/** Choice chips: answers to a question from the AI, and "Apply to". */
const CHIP = "inline-flex h-9 cursor-pointer items-center rounded-full border-none px-3.5 text-[14px] leading-[normal] font-medium";
const CHIP_OFF = "bg-white text-navy hover:bg-cloud";
const CHIP_ON = "bg-cobalt-subtle text-cobalt-deep";
const RING_OFF = { boxShadow: "inset 0 0 0 1px var(--border-strong)" };
const RING_ON = { boxShadow: "inset 0 0 0 1.5px var(--cobalt)" };

const BUBBLE = "max-w-[290px] self-start rounded-[14px_14px_14px_4px] bg-cloud px-3.5 py-2.5 text-[14px] leading-5 text-navy";

/** "Ask AI" side panel (ReviewAsk, ReviewAskDone and ReviewAskClarify boards). */
export function AiPanel({
  messages,
  applyTo,
  chosenPages,
  busy,
  pageCount,
  onSend,
  onApplyTo,
  onChosenPages,
  onClose,
}: {
  messages: AiMessage[];
  applyTo: ApplyTo;
  chosenPages: string;
  busy: boolean;
  pageCount: number;
  onSend: (text: string) => void;
  onApplyTo: (a: ApplyTo) => void;
  onChosenPages: (v: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  // "Choose pages" with no page typed that exists: nothing to send to.
  const noPages = applyTo === "choose" && parsePageList(chosenPages, pageCount).length === 0;
  const send = (t: string) => {
    if (!t.trim() || busy || noPages) return;
    onSend(t.trim());
    setText("");
  };
  const lastDone = [...messages].reverse().find((m) => m.role === "ai" && m.kind !== "thinking");
  const canSend = !!text.trim() && !busy && !noPages;
  /** A question from the AI is waiting for its answer: "Apply to" sits under its choices (ReviewAskClarify board). */
  const asking = !busy && lastDone?.role === "ai" && lastDone.kind === "clarify" && messages[messages.length - 1] === lastDone;
  // Not in the Ask and Done boards: kept there, above the box, so the pages a change goes to can always be picked.
  const applyBlock = (
    <div className="flex flex-col gap-2">
      <span id="ai-apply-to" className="text-[13px] leading-[18px] font-semibold text-navy">
        Apply to
      </span>
      <div role="radiogroup" aria-labelledby="ai-apply-to" className="flex flex-wrap gap-2">
        {(
          [
            ["this", "This page"],
            ["choose", "Choose pages"],
            ["all", "All pages"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={applyTo === v}
            onClick={() => onApplyTo(v)}
            className={cn(CHIP, applyTo === v ? CHIP_ON : CHIP_OFF)}
            style={applyTo === v ? RING_ON : RING_OFF}
          >
            {label}
          </button>
        ))}
      </div>
      {applyTo === "choose" && (
        <label className="df-field">
          <span>{`Pages (1–${pageCount})`}</span>
          <Input
            value={chosenPages}
            placeholder="For example: 1-5, 8"
            onChange={(e) => onChosenPages(e.target.value)}
            className="h-10"
          />
        </label>
      )}
    </div>
  );

  return (
    <aside
      aria-label="Ask AI"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) onClose();
      }}
      className="box-border flex min-h-0 w-[360px] shrink-0 flex-col gap-4 border-t border-l border-border bg-white px-5 pt-5 pb-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <strong className="text-[16px] leading-6 font-semibold text-navy">Ask AI</strong>
          {messages.length === 0 && (
            <span className="text-[13px] leading-[18px] text-text-2">
              Tell AI what you&apos;d like to change. Your changes will be applied across documents.
            </span>
          )}
        </div>
        <IconButton aria-label="Close Ask AI" className="size-8" onClick={onClose}>
          <X size={16} strokeWidth={2} aria-hidden />
        </IconButton>
      </div>
      <div ref={listRef} className="df-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1" aria-live="polite">
        {messages.map((m, i) => {
          if (m.role === "user") {
            return (
              <div
                key={m.id}
                className="max-w-[260px] self-end rounded-[14px_14px_4px_14px] bg-cobalt-subtle px-3.5 py-2.5 text-[14px] leading-5 text-navy"
              >
                {m.text}
              </div>
            );
          }
          if (m.kind === "thinking") {
            return (
              <div key={m.id} className={cn(BUBBLE, "flex h-10 items-center gap-2")}>
                <span className="sr-only">Thinking</span>
                {[0, 1, 2].map((k) => (
                  <i key={k} aria-hidden className="df-pulse size-2 rounded-full bg-cobalt" style={{ animationDelay: `${k * 0.2}s` }} />
                ))}
              </div>
            );
          }
          if (m.kind === "clarify") {
            // The answer already given to this question, if any.
            const next = messages[i + 1];
            const answer = next?.role === "user" ? next.text : null;
            return (
              <Fragment key={m.id}>
                <div className={BUBBLE}>{m.text}</div>
                <div className="flex flex-wrap gap-2">
                  {m.options.map((o) => (
                    <button
                      key={o}
                      type="button"
                      disabled={busy || noPages || m !== lastDone}
                      onClick={() => send(o)}
                      className={cn(CHIP, o === answer ? CHIP_ON : CHIP_OFF, "disabled:cursor-default", o !== answer && "disabled:opacity-60")}
                      style={o === answer ? RING_ON : RING_OFF}
                    >
                      {o}
                    </button>
                  ))}
                </div>
                {asking && m === lastDone && applyBlock}
              </Fragment>
            );
          }
          return (
            <div key={m.id} className={BUBBLE}>
              {m.text}
            </div>
          );
        })}
      </div>
      {!asking && applyBlock}
      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {AI_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy || noPages}
              onClick={() => send(s)}
              className="min-h-9 max-w-full cursor-pointer rounded-[18px] border-none bg-white px-3.5 py-2 text-left text-[14px] leading-5 font-normal text-text-2 hover:bg-cloud disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-white"
              style={{ boxShadow: "inset 0 0 0 1px var(--border)" }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label className="flex h-12 min-w-0 flex-1 items-center rounded-lg border border-border-input bg-white px-3.5 focus-within:border-cobalt focus-within:outline-2 focus-within:outline-cobalt">
          <input
            ref={inputRef}
            type="text"
            aria-label="What would you like to change?"
            placeholder="What would you like to change?"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-text outline-none"
          />
        </label>
        <IconButton
          type="submit"
          aria-label="Send"
          disabled={!canSend}
          className="size-12 rounded-lg bg-lime text-navy hover:bg-lime disabled:bg-cloud disabled:text-text-disabled disabled:hover:bg-cloud"
        >
          <ArrowRight size={18} strokeWidth={2} aria-hidden />
        </IconButton>
      </form>
    </aside>
  );
}
