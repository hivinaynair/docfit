"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileText, Trash2 } from "lucide-react";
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
import { ProjectsFrame } from "./projects-frame";
import type { ProjectListItem } from "@/lib/project/api-types";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

function status(p: ProjectListItem) {
  if (p.documentCount > 0) {
    const docs = `${p.documentCount} ${p.documentCount === 1 ? "document" : "documents"}`;
    return p.exported ? docs : `Draft · ${docs}`;
  }
  if (p.hasSpreadsheet && p.hasTemplate) return "Files added";
  if (p.hasSpreadsheet || p.hasTemplate) return "1 of 2 files added";
  return "Not started";
}

/** Projects page for the /states gallery: frame + list, no network calls. */
export function ProjectsScreen({
  user,
  projects,
  preview = false,
}: {
  user: { name: string; initials: string; email?: string; image?: string | null };
  projects: ProjectListItem[];
  preview?: boolean;
}) {
  return (
    <ProjectsFrame account={<AccountMenu user={user} size="sm" />}>
      <ProjectList projects={projects} preview={preview} />
    </ProjectsFrame>
  );
}

/** The list: open, delete, or start the first one. `preview` disables network calls (states gallery). */
export function ProjectList({ projects, preview = false }: { projects: ProjectListItem[]; preview?: boolean }) {
  const router = useRouter();
  // Fresh props win (after a refresh); deleted ones stay hidden meanwhile.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const list = projects.filter((p) => !removed.has(p.id));
  const [confirm, setConfirm] = useState<ProjectListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const saved = useSavedNotice();

  const remove = async (p: ProjectListItem) => {
    setBusy(true);
    setProblem(null);
    try {
      if (!preview) {
        const res = await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
        if (res.status === 401) return router.push("/sign-in");
        if (!res.ok && res.status !== 404) throw new Error(String(res.status));
      }
      setRemoved((r) => new Set(r).add(p.id));
      setConfirm(null);
      router.refresh();
    } catch {
      setProblem("We couldn't delete that project. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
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
            Start one with your spreadsheet and a Word template. You&apos;ll get one document for each row.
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
              data-testid="project-row"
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
      {saved && (
        <div role="status" className="pointer-events-none fixed bottom-10 left-1/2 z-40 -translate-x-1/2">
          <span className="df-toast">
            <span className="df-tile df-tile--success">
              <Check size={14} strokeWidth={3} aria-hidden />
            </span>
            Saved as a draft. Pick up where you left off any time.
          </span>
        </div>
      )}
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
    </>
  );
}

/** After "Save as draft" the review step sends people here with ?saved=draft: confirm it once, then tidy the URL. */
function useSavedNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("saved") !== "draft") return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const show = setTimeout(() => {
      url.searchParams.delete("saved");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setShown(true);
      hide = setTimeout(() => setShown(false), 5000);
    }, 0);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);
  return shown;
}
