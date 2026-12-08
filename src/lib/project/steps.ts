import type { StepId } from "./types";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "spreadsheet", label: "Add spreadsheet" },
  { id: "template", label: "Add template" },
  { id: "match", label: "Match fields" },
  { id: "review", label: "Review & edit" },
  { id: "export", label: "Export" },
];
