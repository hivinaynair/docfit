import { ProjectStep } from "@/components/project/project-root";
import { TemplateStep } from "@/components/steps/template-step";

export const metadata = { title: "Upload template · Docfit" };

export default function TemplatePage() {
  return (
    <ProjectStep step="template">
      <TemplateStep />
    </ProjectStep>
  );
}
