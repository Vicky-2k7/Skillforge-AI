import { useState } from "react";
import { AlertTriangle, ArrowRight, BookOpen, Bot, ListChecks } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/common/StateViews";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/utils/cn";

const SEVERITY_LEVELS = [
  {
    name: "Critical",
    threshold: "Below 50%",
    description: "Revisit the foundations and work through guided examples.",
    marker: "bg-danger",
    text: "text-danger",
  },
  {
    name: "Moderate",
    threshold: "50–74%",
    description: "Practise retrieval and clarify the ideas that still feel uncertain.",
    marker: "bg-warning",
    text: "text-warning",
  },
  {
    name: "On track",
    threshold: "75% and above",
    description: "Keep the topic fresh with a planned review.",
    marker: "bg-teal",
    text: "text-teal",
  },
] as const;

const DIAGNOSTIC_STEPS = [
  {
    title: "Evidence",
    detail: "Graded quiz answers and verified tutor checks for one topic.",
  },
  {
    title: "Mastery score",
    detail: "A weighted score from recent accuracy and question difficulty.",
  },
  {
    title: "Severity label",
    detail: "Critical below 50%, moderate from 50–74%, on track from 75%.",
  },
  {
    title: "Next action",
    detail: "Re-explain in Studio, practise with the Tutor, or take a targeted quiz.",
  },
] as const;

export function WeaknessesPage() {
  const [severity, setSeverity] = useState<"all" | "critical" | "moderate">("all");
  const emptyTitle =
    severity === "all"
      ? "No assessed topics yet"
      : severity === "critical"
        ? "No critical topics assessed"
        : "No moderate topics assessed";

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-warning/20 bg-warning/10 text-warning">
            <AlertTriangle aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">Knowledge diagnostics</p>
            <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
              Weakness detection
            </h2>
            <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
              Severity is based on assessed mastery, not unverified estimates. Topics are ranked by
              evidence from real attempts.
            </p>
          </div>
        </div>
        <Tabs
          value={severity}
          onValueChange={(value) => setSeverity(value as "all" | "critical" | "moderate")}
        >
          <TabsList aria-label="Filter topics by severity">
            <TabsTrigger value="all">All topics</TabsTrigger>
            <TabsTrigger value="critical">Critical</TabsTrigger>
            <TabsTrigger value="moderate">Moderate</TabsTrigger>
          </TabsList>
        </Tabs>
      </section>

      {/* Severity distribution */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-4">
        {SEVERITY_LEVELS.map((level) => (
          <div key={level.name} className="min-w-0 border-border px-4 py-3 sm:border-l sm:first:border-l-0">
            <div className="flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-full", level.marker)} aria-hidden="true" />
              <p className="text-[10.5px] font-medium text-foreground-secondary">{level.name}</p>
            </div>
            <p className="mt-2 font-heading text-[22px] font-bold leading-none tabular-nums text-foreground-muted">
              0
            </p>
            <p className="mt-1.5 text-[10px] text-foreground-muted">{level.threshold}</p>
          </div>
        ))}
        <div className="min-w-0 border-t border-border px-4 py-3 sm:border-l sm:border-t-0">
          <p className="text-[10.5px] font-medium text-foreground-secondary">Topics assessed</p>
          <p className="mt-2 font-heading text-[22px] font-bold leading-none tabular-nums text-foreground-muted">
            0
          </p>
          <p className="mt-1.5 text-[10px] text-foreground-muted">Need at least one answer</p>
        </div>
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Focus queue */}
        <section className="panel flex min-w-0 flex-col overflow-hidden">
          <header className="panel-head px-4">
            <div>
              <p className="eyebrow">Focus queue</p>
              <h2 className="mt-0.5 font-heading text-[15px] font-bold text-foreground">
                Topics to revisit
              </h2>
            </div>
            <span className="meta normal-case tracking-normal">
              {severity === "all" ? "0 topics assessed" : `0 ${severity} topics`}
            </span>
          </header>

          <div className="flex flex-1 flex-col justify-center">
            <EmptyState
              className="min-h-0 border-0 bg-transparent px-4 py-10 sm:px-7"
              icon={<BookOpen className="h-4 w-4" />}
              title={emptyTitle}
              description={
                severity === "all"
                  ? "Complete a quiz or a tutor concept check to establish mastery. Topics appear here only after there is real assessment data."
                  : `No topic is currently at ${severity} level. Filtered lists stay empty until graded answers exist.`
              }
            />
          </div>

          <footer className="border-t border-border px-4 py-2.5 text-[10px] leading-relaxed text-foreground-muted">
            A topic needs at least one evaluated answer before it can be listed. Quiz grading and
            tutor checks need the backend.
          </footer>
        </section>

        {/* Diagnostic rail */}
        <aside className="min-w-0 space-y-3">
          <section className="panel overflow-hidden">
            <div className="panel-head px-4">
              <h2 className="font-heading text-[13px] font-bold text-foreground">Mastery guide</h2>
              <span className="meta">Thresholds</span>
            </div>
            <ul className="divide-y divide-border/70">
              {SEVERITY_LEVELS.map((level) => (
                <li key={level.name} className="flex gap-2.5 px-4 py-2.5">
                  <span
                    className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", level.marker)}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <p className={cn("text-[11.5px] font-semibold", level.text)}>{level.name}</p>
                      <p className="font-mono text-[10px] text-foreground-muted">
                        {level.threshold}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-foreground-secondary">
                      {level.description}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-head px-4">
              <h2 className="font-heading text-[13px] font-bold text-foreground">
                How a gap is confirmed
              </h2>
            </div>
            <ol className="divide-y divide-border/70">
              {DIAGNOSTIC_STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-2.5 px-4 py-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-mono text-[9px] text-foreground-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-foreground">{step.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-foreground-muted">
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="panel p-4">
            <p className="eyebrow">Recommended next step</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link to="/studio">
                  <BookOpen aria-hidden="true" className="h-3.5 w-3.5" /> Studio
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link to="/tutor">
                  <Bot aria-hidden="true" className="h-3.5 w-3.5" /> Tutor
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link to="/quizzes">
                  <ListChecks aria-hidden="true" className="h-3.5 w-3.5" /> Quiz
                </Link>
              </Button>
            </div>
            <Link
              to="/analytics"
              className="link-quiet mt-3.5"
            >
              Review learning analytics <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
