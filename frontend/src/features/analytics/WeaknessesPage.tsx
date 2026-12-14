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
  },
  {
    name: "Moderate",
    threshold: "50–74%",
    description: "Practice retrieval and clarify the ideas that still feel uncertain.",
    marker: "bg-warning",
  },
  {
    name: "On track",
    threshold: "75% and above",
    description: "Keep the topic fresh with a planned review.",
    marker: "bg-teal",
  },
] as const;

export function WeaknessesPage() {
  const [severity, setSeverity] = useState<"all" | "critical" | "moderate">("all");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-warning/20 bg-warning/10 text-warning">
            <AlertTriangle aria-hidden="true" className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">Topic focus</p>
            <p className="mt-1 text-[11px] text-foreground-muted">
              Severity is based on assessed mastery, not unverified estimates.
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
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(270px,0.7fr)]">
        <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface">
          <header className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                Focus queue
              </p>
              <h2 className="mt-1 font-heading text-[15px] font-bold text-foreground">Topics to revisit</h2>
            </div>
            <span className="w-fit text-[10px] font-medium text-foreground-muted">
              {severity === "all" ? "No filtered topics" : "No " + severity + " topics"}
            </span>
          </header>
          <div className="flex flex-1 flex-col justify-center">
            <EmptyState
              className="min-h-0 border-0 bg-transparent px-4 py-10 sm:px-7"
              icon={<BookOpen className="h-5 w-5" />}
              title="No assessed topics yet"
              description="Complete a quiz or a tutor concept check to establish mastery. Topics appear here only after there is real assessment data."
            />
          </div>
          <footer className="border-t border-border px-5 py-3 text-[10px] leading-relaxed text-foreground-muted sm:px-6">
            A topic needs at least one evaluated answer before it can be listed.
          </footer>
        </section>

        <aside className="rounded-2xl border border-border bg-canvas/35 p-5 sm:p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">
            Mastery guide
          </p>
          <h2 className="mt-1 font-heading text-[15px] font-bold text-foreground">Choose a useful next step</h2>
          <ul className="mt-5 space-y-4">
            {SEVERITY_LEVELS.map((level) => (
              <li key={level.name} className="flex gap-3">
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", level.marker)} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="text-[11px] font-semibold text-foreground">{level.name}</p>
                    <p className="text-[10px] font-mono text-foreground-muted">{level.threshold}</p>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-foreground-secondary">{level.description}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5 border-t border-border pt-4">
            <p className="text-[10px] font-semibold text-foreground">Build understanding with</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link to="/studio"><BookOpen aria-hidden="true" className="h-3.5 w-3.5" /> Studio</Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link to="/tutor"><Bot aria-hidden="true" className="h-3.5 w-3.5" /> Tutor</Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link to="/quizzes"><ListChecks aria-hidden="true" className="h-3.5 w-3.5" /> Quiz</Link>
              </Button>
            </div>
            <Link
              to="/analytics"
              className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-medium text-primary-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Review learning analytics <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
