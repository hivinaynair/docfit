import { ReviewStep } from "@/components/steps/review-step";

// Loads its data in the browser (see the project layout).
export const instant = false;

export const metadata = { title: "Review · Docfit" };

export default function ReviewPage() {
  return <ReviewStep />;
}
