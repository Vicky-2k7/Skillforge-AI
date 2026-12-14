import {
  Activity,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  GraduationCap,
  Repeat2,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/common/StateViews";
import { Button } from "@/components/ui/button";

const LEARNING_METRICS = [
  { label: "Mastery tracked", value: "—", detail: "After a topic is assessed", icon: Target },
  { label: "Study time", value: "—", detail: "After a study session", icon: Timer },
  { label: "Quizzes completed", value: "—", detail: "After an evaluated quiz", icon: GraduationCap },
  { label: "Revisions due", value: "—", detail: "After tasks are scheduled", icon: CalendarClock },
] as const;

const LEARNING_STEPS = [
  { icon: BookOpen, label: "Start with your material" },
  { icon: BrainCircuit, label: "Make sense of one concept" },
  { icon: Repeat2, label: "Return to what matters" },
] as const;

export function DashboardPage() {
  return (
    <div className="space-y-7 sm:space-y-8">
      <section className="grid overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,0.8fr)]">
        <div className="flex flex-col items-start justify-center px-6 py-7 sm:px-9 sm:py-9 lg:py-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-soft">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            Your learning workspace
          </div>
          <h2 className="mt-5 max-w-2xl font-heading text-[26px] font-bold leading-[1.18] tracking-[-0.035em] text-foreground sm:text-[32px]">
            Build a stronger grasp,
            <br className="hidden sm:block" /> one session at a time.
          </h2>
          <p className="mt-3 max-w-xl text-[13px] leading-6 text-foreground-secondary sm:text-sm">
            Bring your course material into focus, practice explaining it, and keep the ideas that matter within reach.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Button asChild>
              <Link to="/library">
                Open My Library <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to="/studio">Explore Learning Studio</Link>
            </Button>
          </div>
        </div>

        <div className="border-t border-border bg-canvas/40 px-6 py-6 sm:px-8 lg:border-l lg:border-t-0 lg:px-7">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-foreground-muted">
            A simple study rhythm
          </p>
          <ol className="mt-5 space-y-5">
            {LEARNING_STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.label} className="flex items-center gap-3.5">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                    <span className="absolute -left-[5px] -top-[5px] flex h-4 w-4 items-center justify-center rounded-full border border-border bg-surface text-[9px] font-semibold text-foreground-muted">
                      {index + 1}
                    </span>
                  </span>
                  <span className="text-[12px] font-medium text-foreground-secondary">{step.label}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-5 border-t border-border pt-4 text-[11px] leading-relaxed text-foreground-muted">
            Your overview will reflect recorded learning activity only.
          </p>
        </div>
      </section>

      <section aria-label="Study metrics summary" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface sm:grid-cols-4">
        {LEARNING_METRICS.map((kpi, index) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`min-w-0 px-4 py-5 sm:px-5 ${index % 2 === 1 ? "border-l border-border" : ""} ${index > 1 ? "border-t border-border sm:border-t-0" : ""} ${index === 2 ? "sm:border-l" : ""}`}
            >
              <div className="flex items-center gap-2">
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-foreground-muted" />
                <span className="truncate text-[11px] font-medium text-foreground-secondary">{kpi.label}</span>
              </div>
              <p className="mt-3 font-heading text-[25px] font-bold leading-none tracking-tight text-foreground sm:text-[28px]">
                {kpi.value}
              </p>
              <p className="mt-2 text-[10px] leading-relaxed text-foreground-muted">{kpi.detail}</p>
            </div>
          );
        })}
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0">
          <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">Your learning record</p>
              <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">Recent activity</h3>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/analytics">View analytics <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
            </Button>
          </div>
          <EmptyState
            className="min-h-[184px] border-0 bg-transparent px-1 py-5"
            icon={<Activity className="h-5 w-5" />}
            title="No sessions recorded yet"
            description="Completed study sessions and assessments will appear here."
          />
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">Keep ideas fresh</p>
              <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">Revision queue</h3>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/revision">Open planner <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
            </Button>
          </div>
          <EmptyState
            className="min-h-[184px] border-0 bg-transparent px-1 py-5"
            icon={<CalendarClock className="h-5 w-5" />}
            title="Nothing due yet"
            description="Revision dates will appear here after a lesson or quiz adds a topic to your schedule."
          />
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">Where to focus</p>
              <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">Topics to revisit</h3>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/weaknesses">View topics <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
            </Button>
          </div>
          <EmptyState
            className="min-h-[184px] border-0 bg-transparent px-1 py-5"
            icon={<BrainCircuit className="h-5 w-5" />}
            title="No topics assessed yet"
            description="Once you study and complete a quiz, this space can point you toward concepts worth another look."
          />
        </div>
      </section>
    </div>
  );
}
