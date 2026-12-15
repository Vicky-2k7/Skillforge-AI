import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  Check,
  CircleDashed,
  FileStack,
  FileText,
  FolderKanban,
  GraduationCap,
  Layers3,
  ListChecks,
  NotebookPen,
  Plus,
  ScanText,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useDocuments,
  usePreferences,
  useQuizDrafts,
  useRevisionTasks,
  useSetRevisionStatus,
  useStudyNoteIndex,
  useSubjects,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/utils/cn";
import { formatShortDate } from "@/utils/formatters";

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const FILE_TYPE_LABEL = { pdf: "PDF", pptx: "PPTX", docx: "DOCX" } as const;

const INTELLIGENCE_SHORTCUTS = [
  { id: "summary", label: "Summary", icon: ScanText },
  { id: "keywords", label: "Keywords", icon: Layers3 },
  { id: "glossary", label: "Glossary", icon: BookOpen },
  { id: "flashcards", label: "Flashcards", icon: NotebookPen },
  { id: "ask", label: "Ask your PDF", icon: Sparkles },
  { id: "concept-map", label: "Concept map", icon: BrainCircuit },
] as const;

export function DashboardPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const { data: subjects } = useSubjects();
  const { data: documents } = useDocuments();
  const { data: noteIds } = useStudyNoteIndex();
  const { data: tasks } = useRevisionTasks();
  const { data: quizDrafts } = useQuizDrafts();
  const setStatus = useSetRevisionStatus();

  const today = todayKey();
  const pendingTasks = tasks.filter((task) => task.status === "pending");
  const dueTasks = pendingTasks.filter((task) => task.scheduled_for <= today);
  const upcomingTasks = pendingTasks
    .filter((task) => task.scheduled_for > today)
    .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
    .slice(0, 3);
  const queue = [...dueTasks, ...upcomingTasks].slice(0, 4);

  const recentDocuments = documents.slice(0, 4);
  const documentsWithoutNotes = documents.filter((document) => !noteIds.includes(document.id));
  const pendingBySubject = new Map<string, number>();
  for (const subject of subjects) {
    pendingBySubject.set(
      subject.id,
      documents.filter((document) => document.subject_id === subject.id).length,
    );
  }

  const isFreshWorkspace = subjects.length === 0 && documents.length === 0;

  const onboardingSteps = [
    {
      title: "Create a subject",
      detail: "Group material for a class, exam or learning goal.",
      done: subjects.length > 0,
      to: "/library",
      action: "Open My Library",
    },
    {
      title: "Add study material",
      detail: "Pick a PDF, PPTX or DOCX. It is checked on this device.",
      done: documents.length > 0,
      to: "/library",
      action: "Add a document",
    },
    {
      title: "Open it in Learning Studio",
      detail: "Use the document workspace for summaries, notes and cards.",
      done: documents.some((document) => Boolean(document.last_opened_at)),
      to: "/studio",
      action: "Open Learning Studio",
    },
    {
      title: "Schedule a revision",
      detail: "Set a manual review date and track it here.",
      done: tasks.length > 0,
      to: "/revision",
      action: "Open Revision Planner",
    },
  ] as const;

  type Recommendation = {
    title: string;
    detail: string;
    cta: string;
    to: string;
  };

  const recommendations: Recommendation[] = [];
  if (subjects.length === 0) {
    recommendations.push({
      title: "Create your first subject",
      detail: "A subject gives your documents, notes and questions a home.",
      cta: "Go to My Library",
      to: "/library",
    });
  } else if (documents.length === 0) {
    recommendations.push({
      title: `Add study material to ${subjects[0].name}`,
      detail: "Your Library is ready. Add a PDF, PPTX or DOCX file to start.",
      cta: "Add a document",
      to: "/library",
    });
  } else {
    if (documentsWithoutNotes.length > 0) {
      recommendations.push({
        title: `Write study notes for ${documentsWithoutNotes[0].original_filename}`,
        detail: "Notes are saved in this browser and become your study guide draft.",
        cta: "Open study workspace",
        to: `/studio?doc=${documentsWithoutNotes[0].id}&tool=study-guide`,
      });
    }
    if (dueTasks.length > 0) {
      recommendations.push({
        title: `Review: ${dueTasks[0].title}`,
        detail: `Scheduled for ${formatShortDate(`${dueTasks[0].scheduled_for}T12:00:00`)}. ${dueTasks.length} task${dueTasks.length === 1 ? "" : "s"} due or overdue.`,
        cta: "Open revision queue",
        to: "/revision",
      });
    } else if (pendingTasks.length === 0) {
      recommendations.push({
        title: "Schedule your next revision",
        detail: "Manual review dates keep earlier material in reach.",
        cta: "Schedule a revision",
        to: "/revision",
      });
    }
    if (quizDrafts.length === 0) {
      recommendations.push({
        title: "Set up a practice quiz",
        detail: "Save difficulty, scope and question count. Generation starts when the quiz service is connected.",
        cta: "Open Adaptive Quizzes",
        to: "/quizzes",
      });
    }
  }

  const stats = [
    {
      label: "Documents",
      value: String(documents.length),
      detail: documents.length === 0 ? "On this device" : "Details kept locally",
      icon: FileStack,
      live: true,
    },
    {
      label: "Subjects",
      value: String(subjects.length),
      detail: subjects.length === 0 ? "None created yet" : "Local subjects",
      icon: FolderKanban,
      live: true,
    },
    {
      label: "Study notes",
      value: String(noteIds.length),
      detail: noteIds.length === 0 ? "No notes written" : "Saved in browser",
      icon: NotebookPen,
      live: true,
    },
    {
      label: "Quiz setups",
      value: String(quizDrafts.length),
      detail: quizDrafts.length === 0 ? "None saved" : "Not generated",
      icon: ListChecks,
      live: true,
    },
    {
      label: "Revisions due",
      value: String(dueTasks.length),
      detail: dueTasks.length === 0 ? "Nothing due today" : "On this device only",
      icon: CalendarClock,
      live: true,
    },
    {
      label: "Assessed topics",
      value: "—",
      detail: "After a quiz is graded",
      icon: Target,
      live: false,
    },
    {
      label: "Mastery tracked",
      value: "—",
      detail: "After a topic is assessed",
      icon: GraduationCap,
      live: false,
    },
    {
      label: "Study time",
      value: "—",
      detail: "After a study session",
      icon: Timer,
      live: false,
    },
  ] as const;

  const firstName = preferences.fullName.trim().split(/\s+/)[0];
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="space-y-4">
      {/* Command strip */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <p className="eyebrow">Learning command center</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 className="font-heading text-[20px] font-bold leading-tight text-foreground">
              {firstName ? `Welcome back, ${firstName}` : "Your learning workspace"}
            </h2>
            <span className="meta normal-case tracking-normal">{dateLabel}</span>
          </div>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            {isFreshWorkspace
              ? "Start with one document. SkillForge turns it into a workspace for notes, questions and revision."
              : `${documents.length} document${documents.length === 1 ? "" : "s"}, ${noteIds.length} note${noteIds.length === 1 ? "" : "s"} and ${pendingTasks.length} pending revision${pendingTasks.length === 1 ? "" : "s"} on this device.`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link to="/studio">
              <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
              Open Studio
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/library">
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              Add material
            </Link>
          </Button>
        </div>
      </section>

      {/* Dense metric strip */}
      <section
        aria-label="Study metrics summary"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-4 xl:grid-cols-8"
      >
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn(
                "min-w-0 border-border px-3.5 py-3",
                index % 2 === 1 ? "border-l" : "",
                index >= 2 ? "border-t sm:border-t-0" : "",
                "sm:border-l sm:first:border-l-0",
                index >= 4 ? "xl:border-t xl:border-l-0 xl:first:border-l-0" : "",
                index >= 4 && index % 4 !== 0 ? "xl:border-l" : "",
                index >= 4 && index % 4 === 0 ? "xl:border-l-0" : "",
                index < 4 ? "xl:border-t-0" : "",
              )}
            >
              <div className="flex items-center gap-1.5">
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    stat.live ? "text-teal" : "text-foreground-muted",
                  )}
                />
                <span className="truncate text-[10.5px] font-medium text-foreground-secondary">
                  {stat.label}
                </span>
              </div>
              <p
                className={cn(
                  "mt-2 font-heading text-[21px] font-bold leading-none tracking-tight tabular-nums",
                  stat.live ? "text-foreground" : "text-foreground-muted",
                )}
              >
                {stat.value}
              </p>
              <p className="mt-1.5 text-[10px] leading-snug text-foreground-muted">{stat.detail}</p>
            </div>
          );
        })}
      </section>

      {/* Onboarding for an empty workspace */}
      {isFreshWorkspace ? (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary-soft">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              <div>
                <h3 className="font-heading text-[13px] font-bold text-foreground">Start here</h3>
                <p className="text-[10.5px] text-foreground-muted">
                  Four steps from an empty workspace to a study routine.
                </p>
              </div>
            </div>
            <span className="meta">0 / 4 done</span>
          </div>
          <ol className="grid divide-y divide-border lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {onboardingSteps.map((step, index) => (
              <li key={step.title} className="flex min-w-0 flex-col gap-2 p-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border-strong font-mono text-[10px] text-foreground-muted">
                    {index + 1}
                  </span>
                  <p className="text-[12px] font-semibold text-foreground">{step.title}</p>
                </div>
                <p className="text-[11px] leading-relaxed text-foreground-secondary">{step.detail}</p>
                <Link to={step.to} className="link-quiet mt-auto pt-1">
                  {step.action} <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-12">
          {/* Main column */}
          <div className="min-w-0 space-y-4 xl:col-span-8">
            {/* Continue learning */}
            <section className="panel overflow-hidden xl:grid xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:divide-x xl:divide-border">
              <div className="min-w-0">
                <div className="panel-head">
                  <div>
                    <p className="eyebrow">Continue learning</p>
                    <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                      Recent documents
                    </h3>
                  </div>
                  <Link to="/library" className="link-quiet shrink-0">
                    Library <ArrowRight aria-hidden="true" className="h-3 w-3" />
                  </Link>
                </div>
                {recentDocuments.length === 0 ? (
                  <div className="flex items-center justify-between gap-3 px-4 py-5">
                    <p className="text-[11.5px] leading-relaxed text-foreground-secondary">
                      No documents are saved on this device yet.
                    </p>
                    <Button asChild variant="secondary" size="sm">
                      <Link to="/library">Add material</Link>
                    </Button>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {recentDocuments.map((document) => {
                      const subject = subjects.find((item) => item.id === document.subject_id);
                      const hasNote = noteIds.includes(document.id);
                      return (
                        <li key={document.id} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated font-mono text-[8.5px] font-semibold uppercase text-teal">
                            {FILE_TYPE_LABEL[document.file_type]}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-semibold text-foreground">
                              {document.original_filename}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-foreground-muted">
                              <span>{subject ? subject.name : "No subject"}</span>
                              <span aria-hidden="true">·</span>
                              <span>{hasNote ? "Notes saved" : "No notes yet"}</span>
                              {document.last_opened_at ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Opened {formatShortDate(document.last_opened_at)}</span>
                                </>
                              ) : null}
                            </p>
                          </div>
                          <Button asChild variant="ghost" size="sm" className="shrink-0">
                            <Link to={`/studio?doc=${document.id}`}>Open</Link>
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="min-w-0 border-t border-border xl:border-t-0">
                <div className="panel-head">
                  <div>
                    <p className="eyebrow">Next steps</p>
                    <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                      Recommended from your data
                    </h3>
                  </div>
                  <Badge variant="secondary">Local</Badge>
                </div>
                {recommendations.length === 0 ? (
                  <div className="flex items-start gap-2.5 px-4 py-5">
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                    <p className="text-[11.5px] leading-relaxed text-foreground-secondary">
                      Every local step is covered. Quiz assessment and mastery insights start when the
                      backend is connected.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {recommendations.slice(0, 3).map((item, index) => (
                      <li key={item.title} className="flex items-start gap-3 px-4 py-2.5">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-mono text-[9px] text-foreground-muted">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold text-foreground">{item.title}</p>
                          <p className="mt-0.5 text-[10.5px] leading-relaxed text-foreground-muted">
                            {item.detail}
                          </p>
                        </div>
                        <Link to={item.to} className="link-quiet mt-0.5 shrink-0">
                          {item.cta} <ArrowRight aria-hidden="true" className="h-3 w-3" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Subjects */}
            <section className="panel overflow-hidden">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Knowledge library</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    Subjects and actual progress
                  </h3>
                </div>
                <Link to="/library" className="link-quiet shrink-0">
                  Manage subjects <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {subjects.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                  <p className="text-[11.5px] text-foreground-secondary">
                    No subjects yet. Create one to group your documents.
                  </p>
                  <Button asChild variant="secondary" size="sm">
                    <Link to="/library">
                      <FolderKanban aria-hidden="true" className="h-3.5 w-3.5" />
                      New subject
                    </Link>
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-border/70">
                  {subjects.slice(0, 5).map((subject) => {
                    const count = pendingBySubject.get(subject.id) ?? 0;
                    const subjectDocs = documents.filter((item) => item.subject_id === subject.id);
                    const noted = subjectDocs.filter((item) => noteIds.includes(item.id)).length;
                    const coverage =
                      subjectDocs.length === 0 ? 0 : Math.round((noted / subjectDocs.length) * 100);
                    return (
                      <li key={subject.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: subject.color_hex }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-semibold text-foreground">
                            {subject.name}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-foreground-muted">
                            {subject.description
                              ? subject.description
                              : `${count} document${count === 1 ? "" : "s"} · ${noted} with notes`}
                          </p>
                        </div>
                        <div className="hidden w-28 shrink-0 sm:block">
                          <div className="flex items-center justify-between text-[9px] text-foreground-muted">
                            <span>Notes coverage</span>
                            <span className="font-mono tabular-nums">{coverage}%</span>
                          </div>
                          <div className="mt-1 h-1 overflow-hidden rounded-full bg-elevated">
                            <div
                              className="h-full rounded-full bg-teal"
                              style={{ width: `${coverage}%` }}
                            />
                          </div>
                        </div>
                        <Link
                          to="/library"
                          className="link-quiet hidden shrink-0 md:inline-flex"
                          aria-label={`Open ${subject.name} in My Library`}
                        >
                          Open
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="border-t border-border px-4 py-2 text-[10px] text-foreground-muted">
                Coverage counts your saved study notes. Mastery scores stay blank until quizzes are
                graded by the backend.
              </p>
            </section>
          </div>

          {/* Right rail */}
          <div className="min-w-0 space-y-4 xl:col-span-4">
            <section className="panel overflow-hidden">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Recall queue</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    Revisions
                  </h3>
                </div>
                <Link to="/revision" className="link-quiet shrink-0">
                  Planner <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {queue.length === 0 ? (
                <div className="px-4 py-4">
                  <p className="text-[11.5px] leading-relaxed text-foreground-secondary">
                    Nothing scheduled. Manual revision tasks appear here and on the planner calendar.
                  </p>
                  <Link to="/revision" className="link-quiet mt-2">
                    Schedule a revision <ArrowRight aria-hidden="true" className="h-3 w-3" />
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-border/70">
                  {queue.map((task) => {
                    const isDue = task.scheduled_for <= today;
                    return (
                      <li key={task.id} className="flex items-center gap-2.5 px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-semibold text-foreground">
                            {task.title}
                          </p>
                          <p className="mt-0.5 text-[10px] text-foreground-muted">
                            {formatShortDate(`${task.scheduled_for}T12:00:00`)}
                          </p>
                        </div>
                        <Badge
                          variant={task.scheduled_for < today ? "danger" : isDue ? "warning" : "secondary"}
                          className="shrink-0"
                        >
                          {task.scheduled_for < today ? "Overdue" : isDue ? "Today" : "Upcoming"}
                        </Badge>
                        {isDue ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="shrink-0 px-2"
                            aria-label={`Complete revision ${task.title}`}
                            onClick={() =>
                              setStatus.mutate(
                                { id: task.id, status: "completed" },
                                {
                                  onSuccess: () =>
                                    toast({
                                      variant: "success",
                                      title: "Revision marked complete",
                                      description: "Saved on this device.",
                                    }),
                                },
                              )
                            }
                          >
                            <Check aria-hidden="true" className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="panel overflow-hidden">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Diagnostics</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    Knowledge gaps
                  </h3>
                </div>
                <Link to="/weaknesses" className="link-quiet shrink-0">
                  View topics <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex items-start gap-2.5 px-4 py-4">
                <CircleDashed aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-foreground-muted" />
                <p className="text-[11.5px] leading-relaxed text-foreground-secondary">
                  No gaps detected. A topic is listed only after a graded quiz or a tutor concept check
                  records real evidence.
                </p>
              </div>
            </section>

            <section className="panel overflow-hidden">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Document intelligence</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    Analysis tools
                  </h3>
                </div>
                <Link to="/studio" className="link-quiet shrink-0">
                  Studio <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-px bg-border p-px">
                {INTELLIGENCE_SHORTCUTS.map((tool) => {
                  const Icon = tool.icon;
                  const target = documents[0]
                    ? `/studio?doc=${documents[0].id}&tool=${tool.id}`
                    : `/studio?tool=${tool.id}`;
                  return (
                    <Link
                      key={tool.id}
                      to={target}
                      className="flex items-center gap-2 bg-surface px-3 py-2.5 text-[11.5px] font-medium text-foreground-secondary transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-teal" />
                      <span className="truncate">{tool.label}</span>
                    </Link>
                  );
                })}
              </div>
              <p className="border-t border-border px-4 py-2 text-[10px] leading-relaxed text-foreground-muted">
                Tools open in Learning Studio. Results need document processing and an AI provider.
              </p>
            </section>
          </div>
        </div>
      )}

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] leading-relaxed text-foreground-muted">
        <FileText aria-hidden="true" className="h-3 w-3" />
        Counts read from data stored in this browser. Mastery, study time and quiz results need the
        backend and are not estimated.
      </p>
    </div>
  );
}
