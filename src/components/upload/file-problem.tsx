"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { PROBLEM_ICONS } from "./illustrations";

export type ProblemTone = "error" | "amber" | "info";
export type ProblemIcon = keyof typeof PROBLEM_ICONS;

export interface ProblemCopy {
  tone: ProblemTone;
  icon: ProblemIcon;
  title: string;
  body: string;
  primary: string;
  secondary?: string;
  note?: { title: string; body: string };
}

/** Shared "file can't be used" layout (FileProblem board). */
export function FileProblem({
  copy,
  onPrimary,
  onSecondary,
  onDropFile,
  keptName,
  onKeep,
}: {
  copy: ProblemCopy;
  onPrimary: () => void;
  onSecondary?: () => void;
  onDropFile?: (file: File) => void;
  /** The file the step had before this one: offered as the way back. */
  keptName?: string;
  onKeep?: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <>
      <div
        className={cn("df-card df-card--solid df-center min-h-[320px] ![box-shadow:none] transition-colors", over && "df-card--drag")}
        role="status"
        onDragOver={(e) => {
          if (!onDropFile) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!onDropFile) return;
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onDropFile(f);
        }}
      >
        <span className={`df-orb df-orb--${copy.tone}`}>{PROBLEM_ICONS[copy.icon]}</span>
        <span className="flex flex-col items-center gap-1.5">
          <strong>{copy.title}</strong>
          <p>{copy.body}</p>
        </span>
        <div className="mt-1 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={onPrimary}>
            {copy.primary}
          </Button>
          {copy.secondary && (
            <Button variant="secondary" onClick={onSecondary}>
              {copy.secondary}
            </Button>
          )}
        </div>
        {keptName && onKeep && (
          <Button variant="ghost" className="max-w-full" onClick={onKeep}>
            <span className="truncate">{`Keep using ${keptName}`}</span>
          </Button>
        )}
      </div>
      {copy.note && (
        <div className="df-note">
          <Info size={18} strokeWidth={1.7} className="mt-px shrink-0 text-text-2" aria-hidden />
          <span>
            <strong>{copy.note.title}</strong>
            {copy.note.body}
          </span>
        </div>
      )}
    </>
  );
}
