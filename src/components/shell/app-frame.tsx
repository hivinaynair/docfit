import type { ReactNode } from "react";
import { cn } from "cn";

/**
 * The rounded app shell floating on the frame background (df-frame + df-app).
 * Children: header, body, footer.
 */
export function AppFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className={cn("df-app", className)}>{children}</div>
    </div>
  );
}

/** Scrollable content area with the dotted canvas and bottom fade. */
export function PageScroll({
  children,
  fade = false,
  className,
}: {
  children: ReactNode;
  fade?: boolean;
  className?: string;
}) {
  return (
    <div className="relative min-h-0 flex-1">
      <div className={cn("df-dots df-scroll absolute inset-0 overflow-y-auto", className)}>{children}</div>
      {fade && <div aria-hidden className="df-fade" />}
    </div>
  );
}
