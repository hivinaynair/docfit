import { notFound } from "next/navigation";
import { StateView } from "@/components/project/state-view";
import { DOCUMENT_VIEWS, PAGE_VIEWS, STATE_FIXTURES } from "@/lib/mock/states";

const ALL = [...STATE_FIXTURES, ...DOCUMENT_VIEWS, ...PAGE_VIEWS];

// A design-review gallery: each state is its own page, so reading the id may block.
export const instant = false;

export function generateStaticParams() {
  return ALL.map((s) => ({ id: s.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${id} · Docfit states` };
}

export default async function StatePage({ params }: { params: Promise<{ id: string }> }) {
  // Design review only: not part of the production app.
  if (process.env.NODE_ENV === "production") notFound();
  const { id } = await params;
  if (!ALL.some((s) => s.id === id)) notFound();
  return <StateView id={id} />;
}
