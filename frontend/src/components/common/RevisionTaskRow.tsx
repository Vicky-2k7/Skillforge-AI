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
    <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong sm:flex-row sm:items-center sm:p-5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-heading text-sm font-bold text-foreground">{task.title}</span>
          {task.is_overdue ? <Badge variant="danger">Overdue</Badge> : null}
          {task.priority === 1 ? <Badge variant="warning">High Priority</Badge> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-foreground-secondary">
          <span>Due {formatShortDate(task.scheduled_for)}</span>
          <span>Interval: {task.interval_days}d</span>
          <span>Ease: {task.ease_factor.toFixed(2)}</span>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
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
            className="h-8 w-8"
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
