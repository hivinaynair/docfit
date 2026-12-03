"use client";

import { useEffect } from "react";
import { Check } from "lucide-react";
import { cn } from "cn";
import { useProject } from "@/lib/project/context";

/** Navy toast (df-toast) at the bottom of the app; hides itself after a few seconds. */
export function ProjectToast({ className }: { className?: string }) {
  const toast = useProject((s) => s.toast);
  const showToast = useProject((s) => s.showToast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => showToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast, showToast]);
  if (!toast) return null;
  return (
    <div role="status" className={cn("pointer-events-none absolute bottom-[112px] left-1/2 z-40 -translate-x-1/2", className)}>
      <span className="df-toast">
        <span className="df-tile df-tile--success">
          <Check size={14} strokeWidth={3} aria-hidden />
        </span>
        {toast}
      </span>
    </div>
  );
}
