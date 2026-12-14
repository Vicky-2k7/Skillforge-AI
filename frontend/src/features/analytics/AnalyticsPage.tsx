import { useState } from "react";
import { Activity, ArrowRight, BarChart3, Brain, Clock3, ListChecks, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { AnalyticsChart } from "@/components/common/AnalyticsChart";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const WINDOWS = {
  "7d": "Past 7 days",
  "30d": "Past 30 days",
  "90d": "Past 90 days",
} as const;

const MEASURES = [
  {
    label: "Topic mastery",
    detail: "Based on evaluated understanding across topics.",
    icon: Brain,
  },
  {
    label: "Study time",
    detail: "Summed from recorded learning sessions.",
    icon: Clock3,
  },
  {
    label: "Assessment accuracy",
    detail: "Calculated from submitted quiz attempts.",
    icon: Target,
  },
] as const;

export function AnalyticsPage() {
  const [windowRange, setWindowRange] = useState<keyof typeof WINDOWS>("30d");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-teal">
            <Activity aria-hidden="true" className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">Learning activity</p>
            <p className="mt-1 text-[11px] text-foreground-muted">
              Metrics use recorded study sessions and evaluated assessments only.
            </p>
          </div>
        </div>
        <Tabs
          value={windowRange}
          onValueChange={(value) => setWindowRange(value as keyof typeof WINDOWS)}
        >
          <TabsList aria-label="Analytics date range">
            <TabsTrigger value="7d">7 days</TabsTrigger>
            <TabsTrigger value="30d">30 days</TabsTrigger>
            <TabsTrigger value="90d">90 days</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(250px,0.7fr)]">
        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex flex-col gap-1 border-b border-border px-5 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                Performance
              </p>
              <h2 className="mt-1 font-heading text-[15px] font-bold text-foreground">Accuracy trend</h2>
            </div>
            <p className="flex items-center gap-2 text-[11px] text-foreground-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
              {WINDOWS[windowRange]}
            </p>
          </header>
          <div className="flex-1 px-3 py-2 sm:px-5">
            <AnalyticsChart
              points={[]}
              emptyTitle="No assessed activity in this window"
              emptyDescription={`${WINDOWS[windowRange]} contains no evaluated quiz attempts. Accuracy appears here after your first evaluated quiz. Nothing is estimated before then.`}
            />
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-5 py-3 text-[10px] text-foreground-muted sm:px-6">
            <span>Evaluated quiz attempts only</span>
            <span>0 attempts in {WINDOWS[windowRange].toLowerCase()}</span>
          </footer>
        </section>

        <aside className="flex flex-col rounded-2xl border border-border bg-canvas/35 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <BarChart3 aria-hidden="true" className="h-4 w-4 text-primary-soft" />
            <h2 className="font-heading text-[13px] font-bold text-foreground">How progress is measured</h2>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-foreground-secondary">
            The workspace builds a learning picture from completed activity. No estimates are shown before data exists.
          </p>
          <dl className="mt-5 divide-y divide-border border-y border-border">
            {MEASURES.map((measure) => {
              const Icon = measure.icon;
              return (
                <div key={measure.label} className="py-3.5">
                  <dt className="flex items-center gap-2 text-[11px] font-semibold text-foreground">
                    <Icon aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                    {measure.label}
                  </dt>
                  <dd className="mt-1 pl-[22px] text-[10px] leading-relaxed text-foreground-muted">
                    {measure.detail}
                  </dd>
                </div>
              );
            })}
          </dl>
          <div className="mt-auto pt-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
              Create your first data point
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link to="/quizzes">
                  <ListChecks aria-hidden="true" className="h-3.5 w-3.5" />
                  Take a quiz
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link to="/studio">
                  Study a lesson
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
