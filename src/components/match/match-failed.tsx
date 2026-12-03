import { CircleAlert, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Centered failure card (MatchFailed / ReviewFailed boards). */
export function FailureCard({
  title,
  body,
  primary,
  secondary,
  onPrimary,
  onSecondary,
}: {
  title: string;
  body: string;
  primary: string;
  secondary: string;
  onPrimary: () => void;
  onSecondary: () => void;
}) {
  return (
    <main className="df-wrap max-w-[820px]">
      <div className="df-head" />
      <div className="df-card df-card--solid df-center" role="alert">
        <span className="df-orb df-orb--error">
          <CircleAlert size={40} strokeWidth={1.6} aria-hidden />
        </span>
        <strong>{title}</strong>
        <p>{body}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={onPrimary}>
            <RotateCw size={18} strokeWidth={1.8} aria-hidden />
            <span>{primary}</span>
          </Button>
          <Button variant="secondary" onClick={onSecondary}>
            {secondary}
          </Button>
        </div>
      </div>
    </main>
  );
}
