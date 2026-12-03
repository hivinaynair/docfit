import { TemplateStep } from "@/components/steps/template-step";

// Loads its data in the browser (see the project layout).
export const instant = false;

export const metadata = { title: "Upload template · Docfit" };

export default function TemplatePage() {
  return <TemplateStep />;
}
