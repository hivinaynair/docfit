import { ProjectStep } from "@/components/project/project-root";
import { MatchStep } from "@/components/steps/match-step";

export const metadata = { title: "Match · Docfit" };

export default function MatchPage() {
  return (
    <ProjectStep step="match">
      <MatchStep />
    </ProjectStep>
  );
}
