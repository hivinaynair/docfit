"use client";

import { useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { FolderIcon } from "./illustrations";

/**
 * Dashed drop card from the Main / TemplateEmpty boards. Any file can be
 * dropped; the step decides what to do with it (wrong types show a problem
 * screen rather than being silently refused).
 */
export function Dropzone({
  illustration,
  title,
  formats,
  accept,
  onFile,
  buttonLabel,
}: {
  illustration: ReactNode;
  title: string;
  formats: string[];
  accept?: string;
  onFile: (file: File) => void;
  /** "Choose spreadsheet" / "Choose template". */
  buttonLabel: string;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  return (
    <div
      className={cn(
        "df-card df-card--dashed df-center min-h-[320px] gap-[18px] transition-colors",
        over && "df-card--drag"
      )}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      {illustration}
      <span className="flex flex-col items-center gap-1">
        <strong className="!text-[16px] !leading-6">{title}</strong>
        <p>or choose it from your computer</p>
      </span>
      <label className="df-btn df-btn--primary relative mt-1 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-cobalt">
        <FolderIcon />
        <span>{buttonLabel}</span>
        <input
          type="file"
          accept={accept}
          className="absolute h-px w-px overflow-hidden opacity-0"
          aria-label={buttonLabel}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
      </label>
      <div className="mt-0.5 flex gap-2" aria-label="Accepted formats">
        {formats.map((f) => (
          <span key={f} className="df-tag">
            {f}
          </span>
        ))}
      </div>
    </div>
  );
}
