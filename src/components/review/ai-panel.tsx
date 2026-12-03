"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, Sparkles, X } from "lucide-react";
import { cn } from "cn";
import { Button, IconButton, TextButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AiMessage, ApplyTo } from "@/lib/project/types";

export const AI_SUGGESTIONS = [
  "Make all names bold",
  "Fit long exam centre names in their space",
  'Change "Std" to "Class" everywhere',
];

const PILL =
  "inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-[13px] font-semibold text-navy";

/** "Ask AI" side panel (ReviewScreen states ask/done/clarify). */
export function AiPanel({
  messages,
  applyTo,
  chosenPages,
  busy,
  pageCount,
  canUndo,
  onSend,
  onApplyTo,
  onChosenPages,
  onUndo,
  onClose,
}: {
  messages: AiMessage[];
  applyTo: ApplyTo;
  chosenPages: string;
  busy: boolean;
  pageCount: number;
  canUndo: boolean;
  onSend: (text: string) => void;
  onApplyTo: (a: ApplyTo) => void;
  onChosenPages: (v: string) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const send = (t: string) => {
    if (!t.trim() || busy) return;
    onSend(t.trim());
    setText("");
  };
  const lastDone = [...messages].reverse().find((m) => m.role === "ai" && m.kind !== "thinking");

  return (
    <aside
      aria-label="Ask AI"
      className="box-border flex min-h-0 w-[340px] shrink-0 flex-col gap-4 border-l border-border bg-white p-5"
    >
      <div className="flex items-center justify-between">
        <strong className="flex items-center gap-2 text-[16px] leading-6 text-navy">
          <Sparkles size={18} strokeWidth={1.8} className="text-cobalt" aria-hidden />
          Ask AI
        </strong>
        <IconButton aria-label="Close Ask AI" onClick={onClose}>
          <X size={18} strokeWidth={2} aria-hidden />
        </IconButton>
      </div>
      <div ref={listRef} className="df-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1" aria-live="polite">
        {messages.length === 0 && (
          <>
            <span className="text-[14px] leading-5 text-text-2">What would you like to change? Try:</span>
            {AI_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="flex cursor-pointer items-center rounded-md border border-border-strong bg-white px-3 py-2.5 text-left text-[14px] leading-5 font-medium text-navy hover:bg-cloud"
              >
                {s}
              </button>
            ))}
          </>
        )}
        {messages.map((m) =>
          m.role === "user" ? (
            <span
              key={m.id}
              className="max-w-[80%] self-end rounded-[16px_16px_4px_16px] bg-cobalt-subtle px-3.5 py-2.5 text-[14px] leading-5 font-medium text-navy"
            >
              {m.text}
            </span>
          ) : m.kind === "thinking" ? (
            <div key={m.id} className={cn(BUBBLE, "flex-row items-center gap-2 text-text-2")}>
              <span className="sr-only">Thinking</span>
              {[0, 1, 2].map((i) => (
                <i
                  key={i}
                  aria-hidden
                  className="df-pulse size-2 rounded-full bg-cobalt"
                  style={{ animationDelay: `${i * 0.2}s` }}
                />
              ))}
            </div>
          ) : m.kind === "clarify" ? (
            <div key={m.id} className={cn(BUBBLE, "gap-2.5")}>
              <span>{m.text}</span>
              <span className="flex flex-wrap gap-2">
                {m.options.map((o) => (
                  <button
                    key={o}
                    type="button"
                    disabled={busy || m !== lastDone}
                    onClick={() => send(o)}
                    className={cn(PILL, "border-border-strong bg-white hover:bg-cloud disabled:cursor-default disabled:opacity-60")}
                  >
                    {o}
                  </button>
                ))}
              </span>
            </div>
          ) : (
            <div key={m.id} className={cn(BUBBLE, "gap-1.5")}>
              <span className="flex items-start gap-2">
                <span
                  aria-hidden
                  className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-leaf text-white"
                >
                  <Check size={12} strokeWidth={3} />
                </span>
                {m.text}
              </span>
              {m.undoable && m === lastDone && canUndo && (
                <TextButton className="self-start text-[14px]" onClick={onUndo}>
                  Undo
                </TextButton>
              )}
            </div>
          )
        )}
      </div>
      <div className="flex flex-col gap-2.5">
        <span id="ai-apply-to" className="text-[13px] text-text-2">
          Apply to
        </span>
        <div role="radiogroup" aria-labelledby="ai-apply-to" className="-mt-1 flex flex-wrap items-center gap-2">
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
              className={cn(
                PILL,
                applyTo === v ? "border-cobalt bg-cobalt-subtle" : "border-border-strong bg-white hover:bg-cloud"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {applyTo === "choose" && (
          <label className="df-field">
            <span>Pages (1–{pageCount})</span>
            <Input
              value={chosenPages}
              placeholder="For example: 1-5, 8"
              onChange={(e) => onChosenPages(e.target.value)}
              className="h-10"
            />
          </label>
        )}
        <form
          className="flex items-center gap-2 rounded-md border border-border-input bg-white py-1.5 pr-1.5 pl-3 focus-within:border-cobalt focus-within:outline-2 focus-within:outline-cobalt"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <input
            ref={inputRef}
            type="text"
            aria-label="What should change?"
            placeholder="What should change?"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-8 min-w-0 flex-1 border-none bg-transparent text-[14px] text-text outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            aria-label="Send"
            disabled={!text.trim() || busy}
            className="w-8 justify-center px-0"
          >
            <ArrowUp size={16} strokeWidth={2.2} aria-hidden />
          </Button>
        </form>
      </div>
    </aside>
  );
}

const BUBBLE =
  "flex flex-col rounded-[16px_16px_16px_4px] border border-border bg-white px-3.5 py-3 text-[14px] leading-5 text-navy shadow-xs";
