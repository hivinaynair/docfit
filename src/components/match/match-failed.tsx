import { FileX } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Failure card under the page title (MapFailed board; also used when preparing documents fails). */
export function FailureCard({
  heading,
  title,
  body,
  primary,
  secondary,
  onPrimary,
  onSecondary,
}: {
  /** Page title above the card ("Match fields"). */
  heading?: string;
  title: string;
  body: string;
  primary: string;
  secondary: string;
  onPrimary: () => void;
  onSecondary: () => void;
}) {
  return (
    <main className="df-wrap">
      <div className="df-head">{heading && <h1>{heading}</h1>}</div>
      <div className="df-card df-card--solid df-center min-h-[320px] !shadow-none" role="alert">
        <span className="df-orb df-orb--error">
          <FileX size={32} strokeWidth={1.6} aria-hidden />
        </span>
        <div className="flex flex-col items-center gap-1.5">
          <strong>{title}</strong>
          <p>{body}</p>
        </div>
        <div className="mt-1 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={onPrimary}>
            {primary}
          </Button>
          <Button variant="secondary" onClick={onSecondary}>
            {secondary}
          </Button>
        </div>
      </div>
    </main>
  );
}
