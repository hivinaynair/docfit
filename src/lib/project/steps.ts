import type { StepId } from "./types";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "spreadsheet", label: "Upload spreadsheet" },
  { id: "template", label: "Upload template" },
  { id: "match", label: "Match" },
  { id: "review", label: "Review" },
  { id: "export", label: "Download" },
];
