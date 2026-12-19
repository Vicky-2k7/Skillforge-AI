import { useState } from "react";
import { Activity, ArrowRight, BarChart3, BookOpen, Clock3, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { AnalyticsChart } from "@/components/common/AnalyticsChart";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useDocuments,
  useQuizDrafts,
  useRevisionTasks,
  useStudyNoteIndex,
  useSubjects,
} from "@/hooks/useWorkspaceStore";
import { cn } from "@/utils/cn";

const WINDOWS = {
  "7d": "Past 7 days",
  "30d": "Past 30 days",
  "90d": "Past 90 days",
} as const;

const MEASURES = [
  {
    label: "Topic mastery",
    detail: "Weighted from evaluated quiz answers and verified tutor checks.",
    icon: Target,
  },
  {
    label: "Study time",
    detail: "Summed from recorded learning sessions in Learning Studio.",
    icon: Clock3,
  },
  {
    label: "Assessment accuracy",
    detail: "Calculated from submitted quiz attempts in the chosen window.",
    icon: Activity,
  },
] as const;

export function AnalyticsPage() {
  const [windowRange, setWindowRange] = useState<keyof typeof WINDOWS>("30d");
  const { data: subjects } = useSubjects();
  const { data: documents } = useDocuments();
  const { data: noteIds } = useStudyNoteIndex();
  const { data: tasks } = useRevisionTasks();
  const { data: quizDrafts } = useQuizDrafts();

  const pendingTasks = tasks.filter((task) => task.status === "pending").length;
  const completedTasks = tasks.filter((task) => task.status === "completed").length;
  const documentsWithoutNotes = documents.filter((document) => !noteIds.includes(document.id)).length;

  const kpis = [
    {
      label: "Documents",
      value: String(documents.length),
      detail: "Local records",
      live: true,
    },
    {
      label: "Study notes",
      value: String(noteIds.length),
      detail: "Saved in browser",
      live: true,
    },
    {
      label: "Revision tasks",
      value: String(tasks.length),
      detail: `${pendingTasks} pending · ${completedTasks} done`,
      live: true,
    },
    {
      label: "Quiz setups",
      value: String(quizDrafts.length),
      detail: "Saved, not generated",
      live: true,
    },
    {
      label: "Assessment accuracy",
      value: "—",
      detail: "After graded attempts",
      live: false,
    },
    {
      label: "Study time",
      value: "—",
      detail: "After recorded sessions",
      live: false,
    },
  ] as const;

  const windowLabel = WINDOWS[windowRange].toLowerCase();

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">Learning performance</p>
          <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
            Learning analytics
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Performance charts use recorded study sessions and evaluated assessments only. Local
            totals show what is stored in this browser right now.
          </p>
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
      </section>

      {/* KPI strip */}
      <section
        aria-label="Workspace totals"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-3 xl:grid-cols-6"
      >
        {kpis.map((kpi, index) => (
          <div
            key={kpi.label}
            className={cn(
              "min-w-0 border-border px-4 py-3",
              index % 2 === 1 ? "border-l" : "",
              index >= 2 ? "border-t sm:border-t-0" : "",
              "sm:border-l sm:first:border-l-0",
              "xl:border-l xl:first:border-l-0 xl:border-t-0",
              index === 3 ? "sm:border-t xl:border-t-0" : "",
              index === 4 ? "sm:border-l-0 xl:border-l" : "",
              index === 5 ? "sm:border-l xl:border-l" : "",
              index === 4 || index === 5 ? "sm:border-t xl:border-t-0" : "",
              index === 3 ? "sm:col-span-1" : "",
              index === 4 ? "sm:col-span-1" : "",
              index === 5 ? "sm:col-span-1" : "",
            )}
          >
            <p className="truncate text-[10.5px] font-medium text-foreground-secondary">
              {kpi.label}
            </p>
            <p
              className={cn(
                "mt-2 font-heading text-[22px] font-bold leading-none tracking-tight tabular-nums",
                kpi.live ? "text-foreground" : "text-foreground-muted",
              )}
            >
              {kpi.value}
            </p>
            <p className="mt-1.5 truncate text-[10px] text-foreground-muted">{kpi.detail}</p>
          </div>
        ))}
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {/* Trend */}
          <section className="panel overflow-hidden">
            <header className="flex flex-col gap-1 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="eyebrow">Performance</p>
                <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                  Accuracy trend
                </h3>
              </div>
              <p className="flex items-center gap-2 text-[11px] text-foreground-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
                {WINDOWS[windowRange]}
              </p>
            </header>
            <div className="px-2 py-1 sm:px-4">
              <AnalyticsChart
                points={[]}
                emptyTitle="No assessed activity in this window"
                emptyDescription={`${WINDOWS[windowRange]} contains no evaluated quiz attempts. Accuracy appears here after your first graded quiz. Nothing is estimated before then.`}
              />
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 text-[10px] text-foreground-muted">
              <span>Evaluated quiz attempts only</span>
              <span>0 attempts in {windowLabel}</span>
            </footer>
          </section>

          {/* Secondary analytic panels */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-3">
            <section className="panel overflow-hidden">
              <div className="panel-head px-4">
                <div className="flex items-center gap-2">
                  <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
                  <h3 className="font-heading text-[12.5px] font-bold text-foreground">
                    Subject coverage
                  </h3>
                </div>
                <span className="meta">{subjects.length}</span>
              </div>
              {subjects.length === 0 ? (
                <div className="px-4 py-5">
                  <p className="text-[11px] leading-relaxed text-foreground-secondary">
                    No subjects yet. Coverage compares saved notes with documents per subject.
                  </p>
                  <Link to="/library" className="link-quiet mt-2">
                    Open My Library <ArrowRight aria-hidden="true" className="h-3 w-3" />
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-border/70">
                  {subjects.slice(0, 4).map((subject) => {
                    const subjectDocs = documents.filter(
                      (document) => document.subject_id === subject.id,
                    );
                    const noted = subjectDocs.filter((document) =>
                      noteIds.includes(document.id),
                    ).length;
                    const coverage =
                      subjectDocs.length === 0 ? 0 : Math.round((noted / subjectDocs.length) * 100);
                    return (
                      <li key={subject.id} className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[11.5px] font-semibold text-foreground">
                            {subject.name}
                          </p>
                          <span className="font-mono text-[10px] tabular-nums text-foreground-muted">
                            {coverage}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-elevated">
                          <div
                            className="h-full rounded-full bg-teal"
                            style={{ width: `${coverage}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[10px] text-foreground-muted">
                          {noted} of {subjectDocs.length} document
                          {subjectDocs.length === 1 ? "" : "s"} have notes
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="border-t border-border px-4 py-2 text-[10px] leading-relaxed text-foreground-muted">
                Based on notes saved locally, not on mastery.
              </p>
            </section>

            <section className="panel overflow-hidden">
              <div className="panel-head px-4">
                <div className="flex items-center gap-2">
                  <Clock3 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                  <h3 className="font-heading text-[12.5px] font-bold text-foreground">
                    Study activity
                  </h3>
                </div>
                <span className="meta">0 sessions</span>
              </div>
              <div className="px-4 py-5">
                <p className="text-[11.5px] font-semibold text-foreground">
                  No study sessions recorded
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-foreground-secondary">
                  Session duration is logged when lesson study runs with the backend. No time is
                  estimated from page visits.
                </p>
              </div>
              <div className="border-t border-border px-4 py-2">
                <Link to="/studio" className="link-quiet">
                  Study a lesson <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
            </section>

            <section className="panel overflow-hidden">
              <div className="panel-head px-4">
                <div className="flex items-center gap-2">
                  <BarChart3 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                  <h3 className="font-heading text-[12.5px] font-bold text-foreground">
                    Assessment activity
                  </h3>
                </div>
                <span className="meta">0 graded</span>
              </div>
              <div className="px-4 py-5">
                <p className="text-[11.5px] font-semibold text-foreground">
                  No graded attempts yet
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-foreground-secondary">
                  {quizDrafts.length === 0
                    ? "No quiz setups are saved. Save one to prepare for the quiz engine."
                    : `${quizDrafts.length} saved setup${quizDrafts.length === 1 ? "" : "s"}, none generated. Scores appear after real grading.`}
                </p>
              </div>
              <div className="border-t border-border px-4 py-2">
                <Link to="/quizzes" className="link-quiet">
                  Open Adaptive Quizzes <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
            </section>
          </div>

          {documents.length > 0 && documentsWithoutNotes > 0 ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-[11px] text-foreground-secondary">
              <span className="font-semibold text-foreground">
                {documentsWithoutNotes} document{documentsWithoutNotes === 1 ? "" : "s"}
              </span>
              have no study notes yet.
              <Link to="/studio" className="link-quiet">
                Open Learning Studio <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </Link>
            </p>
          ) : null}
        </div>

        {/* Measurement guide */}
        <aside className="panel h-fit overflow-hidden">
          <div className="panel-head px-4">
            <div className="flex items-center gap-2">
              <BarChart3 aria-hidden="true" className="h-3.5 w-3.5 text-primary-soft" />
              <h2 className="font-heading text-[13px] font-bold text-foreground">
                How progress is measured
              </h2>
            </div>
          </div>
          <div className="px-4 py-3">
            <p className="text-[11px] leading-relaxed text-foreground-secondary">
              The workspace builds a learning picture from completed activity. No estimates are shown
              before data exists.
            </p>
            <dl className="mt-3 divide-y divide-border border-y border-border">
              {MEASURES.map((measure) => {
                const Icon = measure.icon;
                return (
                  <div key={measure.label} className="py-3">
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

            <div className="border-t border-border pt-3">
              <p className="text-[10.5px] leading-relaxed text-foreground-muted">
                The {WINDOWS[windowRange].toLowerCase()} window filters graded attempts only. Local
                totals above are not time-filtered.
              </p>
            </div>

            <div className="pt-4">
              <p className="eyebrow">Create your first data point</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild variant="secondary" size="sm">
                  <Link to="/quizzes">Take a quiz</Link>
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/studio">
                    Study a lesson <ArrowRight aria-hidden="true" className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
