"use client";

import { useState, type ReactNode } from "react";
import { FileText, FileX, Image as ImageIcon, Info, Lock } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

export type ProblemTone = "error" | "amber" | "info";
export type ProblemIcon = "file" | "image" | "lock" | "doc" | "info";

export interface ProblemCopy {
  tone: ProblemTone;
  icon: ProblemIcon;
  title: string;
  body: string;
  primary: string;
  secondary?: string;
  showDrop: boolean;
  note?: { title: string; body: string };
}

const ICONS: Record<ProblemIcon, ReactNode> = {
  file: <FileX size={36} strokeWidth={1.6} aria-hidden />,
  image: <ImageIcon size={36} strokeWidth={1.6} aria-hidden />,
  lock: <Lock size={36} strokeWidth={1.6} aria-hidden />,
  doc: <FileText size={36} strokeWidth={1.6} aria-hidden />,
  info: <Info size={36} strokeWidth={1.6} aria-hidden />,
};

/** Shared "file can't be used" layout (FileProblem board). */
export function FileProblem({
  copy,
  onPrimary,
  onSecondary,
  onDropFile,
}: {
  copy: ProblemCopy;
  onPrimary: () => void;
  onSecondary?: () => void;
  onDropFile?: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <>
      <div
        className={cn("df-card df-card--solid df-center transition-colors", over && "df-card--drag")}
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
        <span className={`df-orb df-orb--${copy.tone}`}>{ICONS[copy.icon]}</span>
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={onPrimary}>
            {copy.primary}
          </Button>
          {copy.secondary && (
            <Button variant="secondary" onClick={onSecondary}>
              {copy.secondary}
            </Button>
          )}
        </div>
        {copy.showDrop && <span className="text-[15px] text-text-2">or drop a different file here</span>}
      </div>
      {copy.note && (
        <div className="df-note">
          <Info size={22} strokeWidth={1.6} className="mt-px shrink-0 text-text-2" aria-hidden />
          <span>
            <strong>{copy.note.title}</strong>
            {copy.note.body}
          </span>
        </div>
      )}
    </>
  );
}
