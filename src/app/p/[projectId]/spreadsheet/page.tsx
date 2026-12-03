import { ProjectStep } from "@/components/project/project-root";
import { SpreadsheetStep } from "@/components/steps/spreadsheet-step";

export const metadata = { title: "Upload spreadsheet · Docfit" };

export default function SpreadsheetPage() {
  return (
    <ProjectStep step="spreadsheet">
      <SpreadsheetStep />
    </ProjectStep>
  );
}
