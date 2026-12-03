import { ProblemScreen } from "@/components/shell/problem-screen";

export const metadata = { title: "Not found · Docfit" };

export default function NotFound() {
  return <ProblemScreen title="We can't find this page" body="It may have been deleted, or it belongs to another account." />;
}
