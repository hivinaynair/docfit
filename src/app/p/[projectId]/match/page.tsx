import { MatchStep } from "@/components/steps/match-step";

// Loads its data in the browser (see the project layout).
export const instant = false;

export const metadata = { title: "Match · Docfit" };

export default function MatchPage() {
  return <MatchStep />;
}
