import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Layers3,
  List,
  Plus,
  Repeat2,
  Sparkles,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { RevisionTaskRow } from "@/components/common/RevisionTaskRow";
import { EmptyState } from "@/components/common/StateViews";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useCreateRevisionTask,
  useDeleteRevision,
  useRescheduleRevision,
  useRevisionTasks,
  useSetRevisionStatus,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { RevisionTask } from "@/types/domain";
import { cn } from "@/utils/cn";

const revisionSchema = z.object({
  title: z.string().trim().min(2, "Enter a revision task title.").max(140, "Use 140 characters or fewer."),
  scheduledFor: z.string().min(1, "Select a target date."),
});

type RevisionValues = z.infer<typeof revisionSchema>;
type RevisionBucket = "due_today" | "overdue" | "upcoming" | "completed";
type PlannerView = "list" | "calendar";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const REVIEW_STAGES = [
  {
    label: "Manual checkpoint",
    detail: "You add a review date now, and it appears in the list, calendar and dashboard.",
    icon: Sparkles,
  },
  {
    label: "Short interval",
    detail: "Automatic short-interval reviews start after a lesson or assessed quiz exists.",
    icon: CalendarClock,
  },
  {
    label: "Longer interval",
    detail: "The same topic returns after a wider gap once real recall data is recorded.",
    icon: Repeat2,
  },
  {
    label: "Consolidation",
    detail: "Topics you keep recalling leave the queue and stay on record.",
    icon: Layers3,
  },
] as const;

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthDays(month: Date) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const dayCount = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((firstWeekday + dayCount) / 7) * 7;

  return Array.from({ length: totalCells }, (_, index) => {
    const dayNumber = index - firstWeekday + 1;
    return dayNumber > 0 && dayNumber <= dayCount
      ? new Date(year, monthIndex, dayNumber)
      : null;
  });
}

export function RevisionPage() {
  const { toast } = useToast();
  const { data: tasks } = useRevisionTasks();
  const createTask = useCreateRevisionTask();
  const setStatus = useSetRevisionStatus();
  const reschedule = useRescheduleRevision();
  const deleteTask = useDeleteRevision();

  const today = dateKey(new Date());

  const [bucket, setBucket] = useState<RevisionBucket>("due_today");
  const [view, setView] = useState<PlannerView>("list");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [taskToReschedule, setTaskToReschedule] = useState<RevisionTask | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [taskToDelete, setTaskToDelete] = useState<RevisionTask | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RevisionValues>({
    resolver: zodResolver(revisionSchema),
    defaultValues: { title: "", scheduledFor: today },
  });

  const onSchedule = (values: RevisionValues) => {
    createTask.mutate(
      { title: values.title, scheduled_for: values.scheduledFor },
      {
        onSuccess: () => {
          setDialogOpen(false);
          reset({ title: "", scheduledFor: values.scheduledFor });
          setBucket(
            values.scheduledFor > today
              ? "upcoming"
              : values.scheduledFor === today
                ? "due_today"
                : "overdue",
          );
          toast({
            variant: "success",
            title: "Revision saved on this device",
            description: `"${values.title.trim()}" is kept in this browser. It is not synced to an account.`,
          });
        },
        onError: (error) => {
          toast({
            variant: "error",
            title: "Revision was not saved",
            description: error instanceof Error ? error.message : "Unknown local storage error.",
          });
        },
      },
    );
  };

  const toRow = (task: (typeof tasks)[number]): RevisionTask => ({
    id: task.id,
    subject_id: task.subject_id ?? "",
    topic_id: "",
    title: task.title,
    status: task.status,
    is_overdue: task.status === "pending" && task.scheduled_for < today,
    priority: task.priority,
    scheduled_for: `${task.scheduled_for}T12:00:00`,
    interval_days: task.interval_days,
    ease_factor: task.ease_factor,
    repetition_number: task.repetition_number,
    rescheduled_count: task.rescheduled_count,
    notes: task.notes,
  });

  const pendingTasks = tasks.filter((task) => task.status === "pending");
  const buckets: Record<RevisionBucket, RevisionTask[]> = {
    due_today: pendingTasks.filter((task) => task.scheduled_for === today).map(toRow),
    overdue: pendingTasks.filter((task) => task.scheduled_for < today).map(toRow),
    upcoming: pendingTasks.filter((task) => task.scheduled_for > today).map(toRow),
    completed: tasks.filter((task) => task.status === "completed").map(toRow),
  };
  const visibleTasks = buckets[bucket];

  const tasksByDate = useMemo(() => {
    const map = new Map<string, typeof tasks>();
    for (const task of tasks) {
      if (task.status !== "pending") continue;
      const list = map.get(task.scheduled_for) ?? [];
      map.set(task.scheduled_for, [...list, task]);
    }
    return map;
  }, [tasks]);

  const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
    calendarMonth,
  );
  const calendarDays = getMonthDays(calendarMonth);
  const monthPrefix = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}`;
  const monthTaskCount = pendingTasks.filter((task) =>
    task.scheduled_for.startsWith(monthPrefix),
  ).length;

  const openScheduleDialog = (date?: string) => {
    reset({ title: "", scheduledFor: date ?? today });
    setDialogOpen(true);
  };

  const bucketLabel = bucket === "due_today" ? "due today" : bucket;

  const statCells = [
    { label: "Due today", value: buckets.due_today.length, tone: "text-foreground" },
    { label: "Overdue", value: buckets.overdue.length, tone: buckets.overdue.length > 0 ? "text-danger" : "text-foreground" },
    { label: "Upcoming", value: buckets.upcoming.length, tone: "text-foreground" },
    { label: "Completed", value: buckets.completed.length, tone: "text-foreground" },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">Recall and revision management</p>
          <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
            Revision planner
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Schedule manual review checkpoints and track them on the list, calendar and dashboard.
            Tasks are saved in this browser only.
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="w-fit shrink-0">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Schedule revision
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Schedule a revision</DialogTitle>
              <DialogDescription>
                Add a manual review checkpoint. It is saved in this browser only until automatic
                revision planning is connected.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSchedule)} noValidate className="mt-2 space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="rev-title">Revision title</Label>
                <Input
                  id="rev-title"
                  placeholder="e.g., Review page replacement"
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? "rev-title-error" : undefined}
                  {...register("title")}
                />
                {errors.title ? (
                  <p id="rev-title-error" className="text-xs text-danger">
                    {errors.title.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rev-date">Scheduled date</Label>
                <Input
                  id="rev-date"
                  type="date"
                  aria-invalid={Boolean(errors.scheduledFor)}
                  aria-describedby={errors.scheduledFor ? "rev-date-error" : undefined}
                  {...register("scheduledFor")}
                />
                {errors.scheduledFor ? (
                  <p id="rev-date-error" className="text-xs text-danger">
                    {errors.scheduledFor.message}
                  </p>
                ) : null}
              </div>

              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save revision</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </section>

      {/* Stat strip */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-4">
        {statCells.map((cell, index) => (
          <div
            key={cell.label}
            className={cn(
              "min-w-0 border-border px-4 py-3",
              index > 0 && "border-l",
              index >= 2 && "border-t sm:border-t-0",
            )}
          >
            <p className="text-[10.5px] font-medium text-foreground-secondary">{cell.label}</p>
            <p
              className={cn(
                "mt-2 font-heading text-[22px] font-bold leading-none tabular-nums",
                cell.tone,
              )}
            >
              {cell.value}
            </p>
          </div>
        ))}
      </section>

      {/* View switch */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={view} onValueChange={(value) => setView(value as PlannerView)}>
          <TabsList aria-label="Revision planner view">
            <TabsTrigger value="list">
              <List aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              List
            </TabsTrigger>
            <TabsTrigger value="calendar">
              <CalendarDays aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Calendar
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="meta normal-case tracking-normal">
          {pendingTasks.length} pending of {tasks.length} task{tasks.length === 1 ? "" : "s"} on this
          device
        </span>
      </div>

      <div
        className={cn(
          "grid min-w-0 gap-4",
          view === "list" && "xl:grid-cols-[minmax(0,1fr)_292px]",
        )}
      >
        <section className="panel min-w-0 self-start overflow-hidden">
          {view === "list" ? (
            <>
              <header className="panel-head px-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated text-teal">
                    <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="eyebrow">Manual scheduling</p>
                    <h2 className="mt-0.5 font-heading text-[15px] font-bold text-foreground">
                      Revision plan
                    </h2>
                  </div>
                </div>
                <span className="meta normal-case tracking-normal">{pendingTasks.length} pending</span>
              </header>

              <div className="flex flex-col gap-2 border-b border-border bg-canvas/30 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-end">
                <Tabs value={bucket} onValueChange={(value) => setBucket(value as RevisionBucket)}>
                  <TabsList aria-label="Filter revision tasks">
                    <TabsTrigger value="due_today">Due today ({buckets.due_today.length})</TabsTrigger>
                    <TabsTrigger value="overdue">Overdue ({buckets.overdue.length})</TabsTrigger>
                    <TabsTrigger value="upcoming">Upcoming ({buckets.upcoming.length})</TabsTrigger>
                    <TabsTrigger value="completed">Completed ({buckets.completed.length})</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {visibleTasks.length === 0 ? (
                <EmptyState
                  className="min-h-0 border-0 bg-transparent px-4 py-10 sm:px-7"
                  icon={<CalendarClock className="h-4 w-4" />}
                  title={`No ${bucketLabel} revision tasks`}
                  description="Schedule a revision above, or add one from the calendar. Tasks stay in this browser only."
                  action={
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => openScheduleDialog()}
                    >
                      <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                      Schedule revision
                    </Button>
                  }
                />
              ) : (
                <ul className="space-y-2 p-3.5 sm:p-4">
                  {visibleTasks.map((task) => (
                    <li key={task.id}>
                      <RevisionTaskRow
                        task={task}
                        onComplete={(taskId) => {
                          setStatus.mutate(
                            { id: taskId, status: "completed" },
                            {
                              onSuccess: () => {
                                toast({
                                  variant: "success",
                                  title: "Revision marked complete",
                                  description: "It moved to the Completed tab on this device.",
                                });
                              },
                            },
                          );
                        }}
                        onReschedule={(taskId) => {
                          const target = tasks.find((item) => item.id === taskId);
                          setTaskToReschedule(task);
                          setRescheduleDate(target?.scheduled_for ?? today);
                        }}
                        onDelete={() => setTaskToDelete(task)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div>
                  <p className="eyebrow">Month view</p>
                  <h3 className="mt-0.5 font-heading text-[14px] font-bold text-foreground">
                    {monthLabel}
                  </h3>
                  <p className="mt-0.5 text-[10.5px] text-foreground-muted">
                    {monthTaskCount} scheduled · select a day to add a revision
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-[10.5px]"
                    onClick={() =>
                      setCalendarMonth(
                        new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1),
                      )
                    }
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Previous month"
                    onClick={() =>
                      setCalendarMonth(
                        (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
                      )
                    }
                  >
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Next month"
                    onClick={() =>
                      setCalendarMonth(
                        (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
                      )
                    }
                  >
                    <ChevronRight aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-7 border-y border-border bg-canvas/30">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="px-1 py-2 text-center font-mono text-[9px] font-semibold uppercase tracking-wide text-foreground-muted"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div
                className="grid grid-cols-7 gap-px bg-border p-px"
                aria-label={`Calendar for ${monthLabel}`}
              >
                {calendarDays.map((date, index) => {
                  if (!date) {
                    return (
                      <div
                        key={`empty-${index}`}
                        className="min-h-[58px] bg-surface sm:min-h-[80px]"
                        aria-hidden="true"
                      />
                    );
                  }
                  const key = dateKey(date);
                  const isToday = key === today;
                  const dayTasks = tasksByDate.get(key) ?? [];
                  return (
                    <div key={key} className="min-h-[58px] bg-surface p-1.5 sm:min-h-[80px] sm:p-2">
                      <button
                        type="button"
                        onClick={() => openScheduleDialog(key)}
                        aria-label={`Schedule a revision on ${key}${dayTasks.length > 0 ? ` (${dayTasks.length} task${dayTasks.length === 1 ? "" : "s"})` : ""}`}
                        className="flex w-full flex-col items-start gap-1 rounded-lg p-0.5 text-left transition-colors hover:bg-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      >
                        <time
                          dateTime={key}
                          aria-current={isToday ? "date" : undefined}
                          className={cn(
                            "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[10px] tabular-nums text-foreground-secondary sm:h-7 sm:min-w-7 sm:text-[11px]",
                            isToday && "bg-primary/15 font-semibold text-primary-soft",
                          )}
                        >
                          {date.getDate()}
                        </time>
                        {dayTasks.slice(0, 2).map((task) => (
                          <span
                            key={task.id}
                            className="w-full truncate rounded border-l-2 border-teal/60 bg-teal/10 px-1 py-0.5 text-[9px] leading-tight text-teal-soft"
                            title={task.title}
                          >
                            {task.title}
                          </span>
                        ))}
                        {dayTasks.length > 2 ? (
                          <span className="text-[9px] text-foreground-muted">
                            +{dayTasks.length - 2} more
                          </span>
                        ) : null}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="border-t border-border px-4 py-2.5 text-[10px] text-foreground-muted">
                Saved tasks appear on their scheduled day. Completed tasks leave the calendar and stay
                in the Completed list tab.
              </p>
            </>
          )}
        </section>

        {view === "list" ? (
          <aside className="panel h-fit self-start overflow-hidden">
            <div className="panel-head px-4">
              <div>
                <p className="eyebrow">Review rhythm</p>
                <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                  How revision will work
                </h3>
              </div>
            </div>
            <ol className="divide-y divide-border/70">
              {REVIEW_STAGES.map((stage, index) => {
                const Icon = stage.icon;
                return (
                  <li key={stage.label} className="flex gap-2.5 px-4 py-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated text-teal">
                      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[11px] font-semibold text-foreground">
                        <span className="mr-1.5 font-mono text-[10px] text-foreground-muted">
                          {index + 1}
                        </span>
                        {stage.label}
                      </p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-secondary">
                        {stage.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="border-t border-border px-4 py-2.5 text-[10px] leading-relaxed text-foreground-muted">
              Automatic review dates are not active. Every task here was scheduled manually and is
              stored on this device only.
            </p>
          </aside>
        ) : null}
      </div>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Revision planning is not connected to a server yet. Tasks are stored in this browser and are
        lost if you clear site data. Automatic spaced review runs after Phase 8; manual scheduling
        works now.
      </p>

      <Dialog
        open={Boolean(taskToReschedule)}
        onOpenChange={(open) => setTaskToReschedule(open ? taskToReschedule : null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reschedule revision</DialogTitle>
            <DialogDescription>
              Move &quot;{taskToReschedule?.title}&quot; to a new date. It stays pending.
            </DialogDescription>
          </DialogHeader>
          <form
            className="mt-3 space-y-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!taskToReschedule || !rescheduleDate) return;
              reschedule.mutate(
                { id: taskToReschedule.id, scheduled_for: rescheduleDate },
                {
                  onSuccess: () => {
                    setTaskToReschedule(null);
                    toast({
                      variant: "success",
                      title: "Revision rescheduled",
                      description: `New date: ${rescheduleDate}. Saved on this device.`,
                    });
                  },
                },
              );
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="rev-reschedule-date">New date</Label>
              <Input
                id="rev-reschedule-date"
                type="date"
                value={rescheduleDate}
                min="2000-01-01"
                onChange={(event) => setRescheduleDate(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setTaskToReschedule(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!rescheduleDate}>
                Save new date
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        onOpenChange={(open) => setTaskToDelete(open ? taskToDelete : null)}
        title="Delete this revision?"
        description={`"${taskToDelete?.title ?? "This task"}" is removed from this browser.`}
        confirmLabel="Delete revision"
        onConfirm={() => {
          if (taskToDelete) {
            deleteTask.mutate(taskToDelete.id);
            toast({ variant: "success", title: "Revision deleted" });
          }
          setTaskToDelete(null);
        }}
      />
    </div>
  );
}
