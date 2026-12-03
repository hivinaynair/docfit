"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { FrameFallback } from "@/components/shell/frame-fallback";
import { getBackend } from "@/lib/project";

/** Creates a project and moves on to its first step. */
export function NewProject() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    getBackend()
      .createProject()
      .then((p) => {
        if (live) router.replace(`/p/${p.id}/spreadsheet`);
      });
    return () => {
      live = false;
    };
  }, [router]);
  return <FrameFallback />;
}
