"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Guest leaving Review (ReviewLeave board). */
export function LeaveReviewDialog({
  open,
  onOpenChange,
  onLeave,
  onSignIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLeave: () => void;
  onSignIn: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        className="max-w-[440px] gap-5 rounded-xl"
        overlayClassName="inset-0 rounded-none bg-[rgba(20,33,61,0.5)]"
      >
        <div className="flex flex-col gap-2">
          <AlertDialogTitle className="text-[20px] leading-7">Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription className="text-[16px] leading-6">
            Your documents will be lost. Sign in to keep them, it&apos;s free.
          </AlertDialogDescription>
        </div>
        <AlertDialogFooter className="gap-3">
          <AlertDialogCancel onClick={onLeave}>Leave anyway</AlertDialogCancel>
          <AlertDialogAction onClick={onSignIn}>Sign in to save</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
