import { CalendarClock, Check, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RevisionTask } from "@/types/domain";
import { formatShortDate } from "@/utils/formatters";

interface RevisionTaskRowProps {
  task: RevisionTask;
  onComplete?: (taskId: string) => void;
  onReschedule?: (taskId: string) => void;
  onDelete?: (taskId: string) => void;
}

export function RevisionTaskRow({ task, onComplete, onReschedule, onDelete }: RevisionTaskRowProps) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 transition-colors hover:border-border-strong sm:flex-row sm:items-center">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate font-heading text-[13px] font-bold text-foreground">
            {task.title}
          </span>
          {task.is_overdue ? (
            <Badge variant="danger" className="px-1.5 py-0.5 text-[9px]">
              Overdue
            </Badge>
          ) : null}
          {task.priority === 1 ? (
            <Badge variant="warning" className="px-1.5 py-0.5 text-[9px]">
              High priority
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-foreground-secondary">
          <span className="font-mono">Due {formatShortDate(task.scheduled_for)}</span>
          <span aria-hidden="true">·</span>
          <span>
            {task.rescheduled_count > 0
              ? `Rescheduled ${task.rescheduled_count}×`
              : "Manual review task"}
          </span>
        </div>
        {task.notes ? (
          <p className="text-[10.5px] leading-relaxed text-foreground-muted">{task.notes}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {task.status === "pending" ? (
          <>
            {onReschedule ? (
              <Button size="sm" variant="secondary" onClick={() => onReschedule(task.id)}>
                <CalendarClock className="h-3.5 w-3.5" />
                Reschedule
              </Button>
            ) : null}
            {onComplete ? (
              <Button size="sm" onClick={() => onComplete(task.id)}>
                <Check className="h-3.5 w-3.5" />
                Complete
              </Button>
            ) : null}
          </>
        ) : (
          <Badge variant="success" className="capitalize">
            {task.status}
          </Badge>
        )}
        {onDelete ? (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => onDelete(task.id)}
            aria-label={`Delete revision ${task.title}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-foreground-secondary" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
