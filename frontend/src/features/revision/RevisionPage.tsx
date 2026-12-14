import { useState } from "react";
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
import { useToast } from "@/hooks/useToast";
import { cn } from "@/utils/cn";

const revisionSchema = z.object({
  title: z.string().trim().min(2, "Enter a revision task title.").max(140),
  scheduledFor: z.string().min(1, "Select a target date."),
});

type RevisionValues = z.infer<typeof revisionSchema>;
type RevisionBucket = "due_today" | "overdue" | "upcoming" | "completed";
type PlannerView = "list" | "calendar";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const REVIEW_STAGES = [
  {
    label: "First pass",
    detail: "A topic enters your plan after a lesson or an assessed quiz.",
    icon: Sparkles,
  },
  {
    label: "Short interval",
    detail: "You revisit the idea while the explanation is still fresh.",
    icon: CalendarClock,
  },
  {
    label: "Longer interval",
    detail: "The same topic returns after a wider gap to test recall.",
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
  return year + "-" + month + "-" + day;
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
  const [bucket, setBucket] = useState<RevisionBucket>("due_today");
  const [view, setView] = useState<PlannerView>("list");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RevisionValues>({
    resolver: zodResolver(revisionSchema),
    defaultValues: { title: "", scheduledFor: "" },
  });

  const onSchedule = (values: RevisionValues) => {
    toast({
      variant: "warning",
      title: "Revision planning is not connected yet",
      description: "Validated task \"" + values.title + "\" for " + values.scheduledFor + ".",
    });
    setDialogOpen(false);
    reset();
  };

  const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(calendarMonth);
  const todayKey = dateKey(new Date());
  const calendarDays = getMonthDays(calendarMonth);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={view} onValueChange={(value) => setView(value as PlannerView)}>
          <TabsList aria-label="Revision planner view">
            <TabsTrigger value="list"><List aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />List</TabsTrigger>
            <TabsTrigger value="calendar"><CalendarDays aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />Calendar</TabsTrigger>
          </TabsList>
        </Tabs>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Schedule revision
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Schedule a revision</DialogTitle>
              <DialogDescription>
                Add a manual review checkpoint. Tasks are validated locally until revision planning is connected.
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
                {errors.title ? <p id="rev-title-error" className="text-xs text-danger">{errors.title.message}</p> : null}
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
                  <p id="rev-date-error" className="text-xs text-danger">{errors.scheduledFor.message}</p>
                ) : null}
              </div>

              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Validate task</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div
        className={cn(
          "grid min-w-0 gap-5",
          view === "list" && "xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.7fr)]",
        )}
      >
        <section className="min-w-0 self-start overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
                <CalendarClock aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                  Spaced review
                </p>
                <h2 className="mt-0.5 font-heading text-[15px] font-bold text-foreground">Revision plan</h2>
              </div>
            </div>
          </header>

          {view === "list" ? (
            <>
              <div className="flex flex-col gap-2 border-b border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6">
                <Tabs value={bucket} onValueChange={(value) => setBucket(value as RevisionBucket)}>
                  <TabsList aria-label="Filter revision tasks">
                    <TabsTrigger value="due_today">Due today</TabsTrigger>
                    <TabsTrigger value="overdue">Overdue</TabsTrigger>
                    <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
                    <TabsTrigger value="completed">Completed</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <EmptyState
                className="min-h-0 border-0 bg-transparent px-4 py-11 sm:px-7"
                icon={<CalendarClock className="h-5 w-5" />}
                title={"No " + bucket.replace("_", " ") + " revision tasks"}
                description="Spaced review tasks appear here after a lesson or quiz adds a topic to your plan."
              />
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 px-5 py-4 sm:px-6">
                <div>
                  <h3 className="font-heading text-[13px] font-bold text-foreground">{monthLabel}</h3>
                  <p className="mt-0.5 text-[10px] text-foreground-muted">No saved revision tasks yet</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Previous month"
                    onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                  >
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Next month"
                    onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                  >
                    <ChevronRight aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-7 border-y border-border bg-canvas/30">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="px-1 py-2 text-center text-[9px] font-semibold uppercase tracking-wide text-foreground-muted sm:py-2.5 sm:text-[10px]">
                    {day}
                  </div>
                ))}
              </div>
              <div
                className="grid grid-cols-7 gap-px bg-border p-px"
                aria-label={"Calendar for " + monthLabel}
              >
                {calendarDays.map((date, index) => {
                  if (!date) {
                    return <div key={"empty-" + index} className="min-h-[54px] bg-surface sm:min-h-[72px]" aria-hidden="true" />;
                  }
                  const isToday = dateKey(date) === todayKey;
                  return (
                    <div key={dateKey(date)} className="min-h-[54px] bg-surface p-1.5 sm:min-h-[72px] sm:p-2">
                      <time
                        dateTime={dateKey(date)}
                        aria-current={isToday ? "date" : undefined}
                        className={cn(
                          "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[10px] tabular-nums text-foreground-secondary sm:h-7 sm:min-w-7 sm:text-[11px]",
                          isToday && "bg-primary/15 font-semibold text-primary-soft",
                        )}
                      >
                        {date.getDate()}
                      </time>
                    </div>
                  );
                })}
              </div>
              <p className="px-5 py-3 text-[10px] text-foreground-muted sm:px-6">
                Calendar entries will appear when revision tasks are saved.
              </p>
            </>
          )}
        </section>

        {view === "list" ? (
          <aside className="rounded-2xl border border-border bg-canvas/35 p-5 self-start sm:p-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">
              Review rhythm
            </p>
            <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">How topics return</h3>
            <ol className="mt-4 space-y-4">
              {REVIEW_STAGES.map((stage, index) => {
                const Icon = stage.icon;
                return (
                  <li key={stage.label} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated text-teal">
                      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[11px] font-semibold text-foreground">
                        <span className="mr-1.5 font-mono text-[10px] text-foreground-muted">{index + 1}</span>
                        {stage.label}
                      </p>
                      <p className="mt-1 text-[10px] leading-relaxed text-foreground-secondary">{stage.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="mt-5 border-t border-border pt-4 text-[10px] leading-relaxed text-foreground-muted">
              Review dates come from your own study activity. No schedule is shown before a topic is recorded.
            </p>
          </aside>
        ) : null}
      </div>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Revision planning is not connected yet. New tasks are validated on this device and not saved.
      </p>
    </div>
  );
}
