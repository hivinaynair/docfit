"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Plus, Trash2 } from "lucide-react";
import { AccountMenu } from "@/components/shell/account-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, IconButton } from "@/components/ui/button";
import type { ProjectListItem } from "@/lib/project/api-types";
import { dropProjectStore } from "@/lib/project/context";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

function status(p: ProjectListItem) {
  if (p.documentCount > 0) return `${p.documentCount} ${p.documentCount === 1 ? "document" : "documents"}`;
  if (p.hasSpreadsheet && p.hasTemplate) return "Files added";
  if (p.hasSpreadsheet || p.hasTemplate) return "1 of 2 files added";
  return "Not started";
}

/** Projects list: open, start new, delete. `preview` disables network calls (states gallery). */
export function ProjectsScreen({
  user,
  projects,
  preview = false,
}: {
  user: { name: string; initials: string; email?: string; image?: string | null };
  projects: ProjectListItem[];
  preview?: boolean;
}) {
  const router = useRouter();
  const [list, setList] = useState(projects);
  const [confirm, setConfirm] = useState<ProjectListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async (p: ProjectListItem) => {
    setBusy(true);
    setProblem(null);
    try {
      if (!preview) {
        const res = await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
        if (res.status === 401) return router.push("/sign-in");
        if (!res.ok && res.status !== 404) throw new Error(String(res.status));
        dropProjectStore(p.id);
      }
      setList((l) => l.filter((x) => x.id !== p.id));
      setConfirm(null);
      router.refresh();
    } catch {
      setProblem("We couldn't delete that project. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className="df-app">
        <header className="box-border flex h-[68px] shrink-0 items-center gap-3 border-b border-border bg-white px-8">
          <Link href="/projects" className="flex items-center gap-3 rounded-sm no-underline" aria-label="Docfit home">
            <span className="df-logo" aria-hidden />
            <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">Docfit</strong>
          </Link>
          <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
          <strong className="text-[14px] leading-5 font-semibold text-navy" aria-current="page">
            Projects
          </strong>
          <span className="flex-1" />
          <AccountMenu user={user} />
        </header>
        <div className="df-dots df-scroll min-h-0 flex-1 overflow-y-auto">
          <main className="mx-auto box-border flex max-w-[880px] flex-col gap-6 px-8 pt-10 pb-16">
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h1 className="m-0 text-[28px] leading-9 font-bold text-navy">Your projects</h1>
                <p className="m-0 text-[15px] leading-6 text-text-2">
                  Projects are kept for 30 days after you last open them, then deleted with their files.
                </p>
              </div>
              <Button variant="primary" asChild>
                <Link href="/new">
                  <Plus size={18} strokeWidth={2} aria-hidden />
                  New project
                </Link>
              </Button>
            </div>
            {problem && (
              <p role="alert" className="m-0 rounded-lg bg-issue-subtle px-3.5 py-2.5 text-[14px] text-issue">
                {problem}
              </p>
            )}
            {list.length === 0 ? (
              <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-white px-8 py-14 text-center">
                <FileText size={32} strokeWidth={1.5} className="text-text-muted" aria-hidden />
                <h2 className="m-0 text-[18px] leading-6 font-bold text-navy">No projects yet</h2>
                <p className="m-0 max-w-[420px] text-[15px] leading-6 text-text-2">
                  Start one with your class spreadsheet and a Word template. You&apos;ll get one document per student.
                </p>
                <Button variant="primary" asChild className="mt-2">
                  <Link href="/new">Start a project</Link>
                </Button>
              </section>
            ) : (
              <ul aria-label="Projects" className="m-0 flex list-none flex-col gap-2.5 p-0">
                {list.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-4 rounded-xl border border-border bg-white px-5 py-4 shadow-xs hover:border-border-strong"
                  >
                    <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-cobalt-subtle text-cobalt-deep">
                      <FileText size={20} strokeWidth={1.8} />
                    </span>
                    <Link href={`/p/${p.id}`} className="flex min-w-0 flex-1 flex-col gap-0.5 no-underline">
                      <strong className="truncate text-[16px] leading-6 font-semibold text-navy">{p.name}</strong>
                      <span className="text-[13px] leading-[18px] text-text-2">
                        {status(p)} · Opened {day.format(new Date(p.lastUsedAt))} · Deleted after {day.format(new Date(p.deleteAfter))}
                      </span>
                    </Link>
                    <IconButton aria-label={`Delete ${p.name}`} onClick={() => setConfirm(p)}>
                      <Trash2 size={18} strokeWidth={1.8} aria-hidden />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </main>
        </div>
      </div>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirm?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the project, its uploaded files and every document made from them. You can&apos;t undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (confirm) void remove(confirm);
              }}
            >
              {busy ? "Deleting…" : "Delete project"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
