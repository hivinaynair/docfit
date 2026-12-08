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

/** Replace spreadsheet / template board. Warns when matches will be lost. */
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
        <div className="df-tile df-tile--attention">
          <TriangleAlert size={18} strokeWidth={1.8} aria-hidden />
        </div>
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>Replace your {target}?</AlertDialogTitle>
          <AlertDialogDescription>
            <strong className="font-semibold text-text">{fileName}</strong> will be swapped for the file you choose.
            {resetsMatches && <> You&apos;ll need to check the matches again.</>}
          </AlertDialogDescription>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep current</AlertDialogCancel>
          <AlertDialogAction variant="dark" onClick={onConfirm}>
            Replace
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Remove spreadsheet / template board. */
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
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="dark" onClick={onConfirm}>
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
