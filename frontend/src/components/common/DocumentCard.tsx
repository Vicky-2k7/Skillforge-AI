import { FileText, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PipelineProgress } from "@/components/common/ProgressIndicator";
import type { DocumentItem, ProcessingJobSummary } from "@/types/domain";
import { formatFileSize, formatShortDate } from "@/utils/formatters";

interface DocumentCardProps {
  document: DocumentItem;
  job?: ProcessingJobSummary | null;
  onOpenStudio?: (documentId: string) => void;
  onRetryProcess?: (documentId: string) => void;
  onDelete?: (documentId: string) => void;
}

const STATUS_BADGE: Record<
  DocumentItem["processing_status"],
  { label: string; variant: "warning" | "cyan" | "success" | "danger" }
> = {
  pending: { label: "Queued", variant: "warning" },
  processing: { label: "Processing", variant: "cyan" },
  completed: { label: "Ready", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
};

export function DocumentCard({
  document,
  job,
  onOpenStudio,
  onRetryProcess,
  onDelete,
}: DocumentCardProps) {
  const statusInfo = STATUS_BADGE[document.processing_status];

  return (
    <Card className="group transition-[border-color,background-color] duration-150 hover:border-border-strong hover:bg-elevated/20">
      <CardContent className="p-5 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-foreground-secondary transition-colors group-hover:text-primary-soft">
              <FileText aria-hidden="true" className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="truncate font-heading text-[13px] font-bold text-foreground">{document.title}</h4>
                <Badge variant="secondary" className="font-mono uppercase">
                  {document.file_type}
                </Badge>
                <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
              </div>
              <p className="mt-1 truncate text-[11px] text-foreground-muted">
                {formatFileSize(document.file_size_bytes)}
                {document.page_count ? ` · ${document.page_count} pages` : ""}
                {` · Uploaded ${formatShortDate(document.created_at)}`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {document.processing_status === "completed" && onOpenStudio ? (
              <Button size="sm" variant="secondary" onClick={() => onOpenStudio(document.id)}>
                Study
              </Button>
            ) : null}
            {document.processing_status === "failed" && onRetryProcess ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onRetryProcess(document.id)}
                aria-label="Retry processing"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            ) : null}
            {onDelete ? (
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onDelete(document.id)}
                aria-label={`Delete ${document.title}`}
              >
                <Trash2 className="h-4 w-4 text-foreground-secondary hover:text-danger" />
              </Button>
            ) : null}
          </div>
        </div>

        {(document.processing_status === "pending" || document.processing_status === "processing") &&
        job ? (
          <div className="mt-4 border-t border-border pt-4">
            <PipelineProgress step={job.current_step} percent={job.progress_percent} />
          </div>
        ) : null}

        {document.processing_status === "failed" && document.error_message ? (
          <p className="mt-4 rounded-lg border border-danger/25 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-danger">
            {document.error_message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
