import { Fragment } from "react";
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
    <div className="df-card flex items-center justify-between gap-4 px-7 py-6">
      <div className="flex min-w-0 items-center gap-4">
        <span className="df-filetile">
          <FileText size={22} strokeWidth={1.7} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="text-[16px] leading-[22px] font-semibold [overflow-wrap:anywhere] text-navy">
            {/* Let long names break after "_" or "-" rather than mid-word. */}
            {name.split(/(?<=[_-])/).map((part, i) => (
              <Fragment key={i}>
                {i > 0 && <wbr />}
                {part}
              </Fragment>
            ))}
          </strong>
          <span className="text-[14px] leading-5 text-text-2">{meta}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <IconButton aria-label={`Remove ${kind}`} className="size-[42px] rounded-[12px]" onClick={onDelete}>
          <Trash size={16} strokeWidth={1.6} aria-hidden />
        </IconButton>
        <Button variant="secondary" size="md" onClick={onReplace}>
          <RefreshCw size={16} strokeWidth={1.8} aria-hidden />
          Replace file
        </Button>
      </div>
    </div>
  );
}
