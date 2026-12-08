"use client";

import type { ReactNode } from "react";
import { useProject, useProjectNav } from "@/lib/project/context";
import type { StepId } from "@/lib/project/types";
import { AccountMenu } from "./account-menu";
import { AppBar } from "./app-bar";
import { StepBar } from "./step-bar";

/** App header: logo (to all projects) and account, then the step bar. */
export function AppHeader({
  step,
  steps = true,
  tools,
}: {
  step: StepId;
  /** Review hides the step bar to give pages room. */
  steps?: boolean;
  /** Controls before the account (Review: undo, redo, history, "Save as draft"). */
  tools?: ReactNode;
}) {
  const user = useProject((s) => s.user);
  const nav = useProjectNav();

  return (
    <div className="flex shrink-0 flex-col">
      <AppBar account={user && <AccountMenu user={user} size="sm" />}>{tools}</AppBar>
      {steps && <StepBar current={step} hrefFor={nav.hrefFor} onStep={nav.goTo} />}
    </div>
  );
}
