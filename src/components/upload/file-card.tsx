import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { FileIcon, ReplaceIcon } from "./illustrations";

interface FileRowProps {
  name: string;
  meta: string;
  onReplace: () => void;
  className?: string;
}

/**
 * Uploaded file: tile, name and details, with Replace (the only action once a file is in).
 * A long name wraps onto the next line; it is never cut off.
 */
export function FileRow({ name, meta, onReplace, className }: FileRowProps) {
  return (
    <div className={cn("flex items-center justify-between gap-6", className)}>
      <div className="flex min-w-0 flex-[1_1_0] items-center gap-3.5">
        <span className="df-filetile">
          <FileIcon />
        </span>
        <div className="flex min-w-0 flex-[1_1_0] flex-col gap-0.5">
          <strong className="min-w-0 text-[16px] leading-6 font-semibold [overflow-wrap:anywhere] text-navy">{name}</strong>
          <span className="text-[13px] leading-[18px] text-text-2">{meta}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="secondary" onClick={onReplace}>
          <ReplaceIcon />
          Replace file
        </Button>
      </div>
    </div>
  );
}

/** The file row as its own card (DataReady board). */
export function FileCard(props: Omit<FileRowProps, "className">) {
  return <FileRow {...props} className="df-card px-5 py-4" />;
}
