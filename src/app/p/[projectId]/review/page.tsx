import { ProjectStep } from "@/components/project/project-root";
import { ReviewStep } from "@/components/steps/review-step";

export const metadata = { title: "Review · Docfit" };

export default function ReviewPage() {
  return (
    <ProjectStep step="review">
      <ReviewStep />
    </ProjectStep>
  );
}
