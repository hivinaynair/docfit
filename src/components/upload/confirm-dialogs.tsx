"use client";

import { TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Target = "spreadsheet" | "template";

/** ReplaceConfirm / TplReplaceConfirm boards. Warns when matches will be lost. */
export function ReplaceDialog({
  open,
  target,
  fileName,
  resetsMatches,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  target: Target;
  fileName: string;
  resetsMatches: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <div className="df-tile df-tile--check">
          <TriangleAlert size={18} strokeWidth={1.8} aria-hidden />
        </div>
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>Replace your {target}?</AlertDialogTitle>
          <AlertDialogDescription>
            Replace <strong className="font-semibold text-text">{fileName}</strong>?
            {resetsMatches && <> You&apos;ll need to check the matches again.</>}
          </AlertDialogDescription>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep current {target}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Replace {target}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** DeleteConfirm / TplDeleteConfirm boards. */
export function RemoveDialog({
  open,
  target,
  fileName,
  resetsMatches,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  target: Target;
  fileName: string;
  resetsMatches: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>Remove your {target}?</AlertDialogTitle>
          <AlertDialogDescription>
            <strong className="font-semibold text-text">{fileName}</strong> will be removed from this project.
            {resetsMatches && <> You&apos;ll need to check the matches again.</>}
          </AlertDialogDescription>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep {target}</AlertDialogCancel>
          <AlertDialogAction variant="dark" onClick={onConfirm}>
            Remove {target}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
