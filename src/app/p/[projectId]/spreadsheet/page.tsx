import { SpreadsheetStep } from "@/components/steps/spreadsheet-step";

// Loads its data in the browser (see the project layout).
export const instant = false;

export const metadata = { title: "Upload spreadsheet · Docfit" };

export default function SpreadsheetPage() {
  return <SpreadsheetStep />;
}
