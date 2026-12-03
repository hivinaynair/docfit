"use client";

import { forwardRef } from "react";

/**
 * Visually hidden file input. Open it from a button with `ref.current.click()`
 * (must happen inside a click handler).
 */
export const HiddenFileInput = forwardRef<
  HTMLInputElement,
  { accept?: string; onFile: (file: File) => void; label: string }
>(function HiddenFileInput({ accept, onFile, label }, ref) {
  return (
    <input
      ref={ref}
      type="file"
      accept={accept}
      aria-label={label}
      tabIndex={-1}
      className="df-sr"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) onFile(f);
      }}
    />
  );
});
