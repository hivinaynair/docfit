import { FileText, RefreshCw, Trash } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";

/** Uploaded file row with Delete + Replace (DataReady / TemplateReady boards). */
export function FileCard({
  name,
  meta,
  onDelete,
  onReplace,
  kind,
}: {
  name: string;
  meta: string;
  onDelete: () => void;
  onReplace: () => void;
  kind: "spreadsheet" | "template";
}) {
  return (
    <div className="df-card flex items-center justify-between gap-4 px-5 py-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="df-filetile">
          <FileText size={20} strokeWidth={1.7} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="truncate text-[16px] leading-6 font-semibold text-navy" title={name}>
            {name}
          </strong>
          <span className="text-[13px] leading-[18px] text-text-2">{meta}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <IconButton aria-label={`Remove ${kind}`} className="size-9 rounded-[10px]" onClick={onDelete}>
          <Trash size={16} strokeWidth={1.6} aria-hidden />
        </IconButton>
        <Button variant="secondary" onClick={onReplace}>
          <RefreshCw size={16} strokeWidth={1.8} aria-hidden />
          Replace file
        </Button>
      </div>
    </div>
  );
}
