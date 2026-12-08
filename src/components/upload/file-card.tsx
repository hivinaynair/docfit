import { Trash } from "lucide-react";
import { cn } from "cn";
import { Button, IconButton } from "@/components/ui/button";
import { FileIcon, ReplaceIcon } from "./illustrations";

interface FileRowProps {
  name: string;
  meta: string;
  onDelete: () => void;
  onReplace: () => void;
  kind: "spreadsheet" | "template";
  className?: string;
}

/**
 * Uploaded file: tile, name and details, with Remove + Replace.
 * A long name wraps onto the next line; it is never cut off.
 */
export function FileRow({ name, meta, onDelete, onReplace, kind, className }: FileRowProps) {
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
        <IconButton aria-label={`Remove ${kind}`} className="size-9 rounded-[10px]" onClick={onDelete}>
          <Trash size={16} strokeWidth={1.6} aria-hidden />
        </IconButton>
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
