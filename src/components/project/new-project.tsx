"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StepSkeleton } from "@/components/shell/step-skeleton";
import { ProblemScreen } from "@/components/shell/problem-screen";
import { getBackend } from "@/lib/project";
import type { ProjectSummary } from "@/lib/project/types";

// One request even when React runs the effect twice (development).
let pending: Promise<ProjectSummary> | null = null;

/** Creates a project and moves on to its first step. */
export function NewProject() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    pending ??= getBackend()
      .createProject()
      .finally(() => setTimeout(() => (pending = null), 1000));
    pending.then(
      (p) => {
        if (live) router.replace(`/p/${p.id}/spreadsheet`);
      },
      () => {
        if (live) setFailed(true);
      }
    );
    return () => {
      live = false;
    };
  }, [router]);
  if (failed) {
    return (
      <ProblemScreen
        title="We couldn't start a new project"
        body="Check your connection and try again."
        action={{ label: "Try again", onClick: () => window.location.reload() }}
      />
    );
  }
  return <StepSkeleton step="spreadsheet" />;
}
