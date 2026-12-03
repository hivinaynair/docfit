import { notFound } from "next/navigation";
import { StateView } from "@/components/project/state-view";
import { DOCUMENT_VIEWS, STATE_FIXTURES } from "@/lib/mock/states";

export function generateStaticParams() {
  return [...STATE_FIXTURES.map((s) => ({ id: s.id })), ...DOCUMENT_VIEWS.map((d) => ({ id: d.id }))];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${id} · Docfit states` };
}

export default async function StatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const known = STATE_FIXTURES.some((s) => s.id === id) || DOCUMENT_VIEWS.some((d) => d.id === id);
  if (!known) notFound();
  return <StateView id={id} />;
}
