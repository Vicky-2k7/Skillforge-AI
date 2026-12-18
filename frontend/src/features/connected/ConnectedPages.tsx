import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AnalyticsChart } from "@/components/common/AnalyticsChart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PdfPreviewDialog } from "@/components/common/PdfPreviewDialog";
import {
  askDocument,
  compareDocuments,
  completeRevision,
  createDocumentFlashcard,
  createRevision,
  createTutorSession,
  deleteDocumentFlashcard,
  deleteRevision,
  explainDocumentPassage,
  generateDocumentTool,
  generateQuiz,
  getAnalyticsOverview,
  getAnalyticsTrends,
  getMasteryTopics,
  getDocumentDetail,
  getDocumentText,
  getMe,
  getQuizAttempt,
  getRevisionBuckets,
  getStudyGuide,
  getTutorSession,
  getWeakTopics,
  listDocumentFlashcards,
  listDocuments,
  listQuizAttempts,
  listQuizSets,
  listSubjects,
  listTutorSessions,
  requestTutorHint,
  rescheduleRevision,
  saveStudyGuide,
  streamTutorMessage,
  skipRevision,
  startQuizAttempt,
  submitQuizAttempt,
  updateDocumentFlashcard,
  updateProfile,
  updatePreferences,
  type EvaluatedQuizResponse,
  type FlashcardRecord,
  type GeneratedQuiz,
  type QuizAttempt,
  type RevisionBuckets,
  type StudyGuideRecord,
  type TutorSession,
} from "@/services/backendApi";
import { ApiClientError } from "@/services/apiClient";
import type {
  DocumentItem,
  LearnerCategory,
  LearningPreferences,
  RevisionTask,
  TopicMasteryDetail,
  TutorMessage,
  TutorMode,
} from "@/types/domain";
import { INTELLIGENCE_TOOLS, type IntelligenceToolId } from "@/features/learning/intelligence";

const inputClass = "h-9 w-full rounded-[10px] border border-border bg-canvas/70 px-3 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";
const panelClass = "panel min-w-0 overflow-hidden";
const modes: Array<{ id: TutorMode; label: string }> = [
  { id: "socratic", label: "Socratic" },
  { id: "concept_check", label: "Concept check" },
  { id: "exam_prep", label: "Exam prep" },
];

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <section className="border-b border-border pb-4"><p className="eyebrow text-primary-soft">{eyebrow}</p><h2 className="mt-1 font-heading text-[20px] font-bold text-foreground">{title}</h2><p className="mt-1 max-w-3xl text-[12px] text-foreground-secondary">{description}</p></section>;
}

function Notice({ children, tone = "error" }: { children: string; tone?: "error" | "info" | "success" }) {
  const styles = tone === "error" ? "border-danger/25 bg-danger/5 text-danger" : tone === "success" ? "border-teal/25 bg-teal/5 text-teal" : "border-primary/20 bg-primary/5 text-foreground-secondary";
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${styles}`}>{children}</div>;
}

function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice>{error instanceof Error ? error.message : "The request could not be completed."}</Notice>;
}

function QueryStatus({ loading, error }: { loading: boolean; error: unknown }) {
  if (loading) return <p role="status" className="text-xs text-foreground-muted">Loading your account data…</p>;
  if (error) return <ErrorText error={error} />;
  return null;
}

function Metric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <article className="panel p-3.5"><p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-muted">{label}</p><p className="mt-1 font-heading text-xl font-bold text-foreground">{value}</p><p className="mt-1 text-[10px] text-foreground-secondary">{detail}</p></article>;
}

function asMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function downloadMarkdown(title: string, content: string): void {
  if (!content.trim()) return;
  const safeName = title.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "study-guide";
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function collectSourcePages(value: unknown): number[] {
  const pages = new Set<number>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node)) {
      if ((key === "page_number" || key === "page_start" || key === "page_end") && typeof child === "number" && child > 0) pages.add(child);
      if ((key === "pages" || key === "source_page_numbers") && Array.isArray(child)) child.forEach((page) => { if (typeof page === "number" && page > 0) pages.add(page); });
      else visit(child);
    }
  };
  visit(value);
  return [...pages].sort((a, b) => a - b);
}

function InsightOutputView({ tool, value, filter, onOpenPage }: { tool: IntelligenceToolId; value: unknown; filter: string; onOpenPage: (page: number) => void }) {
  const data = recordOf(value);
  const pages = collectSourcePages(value);
  const matches = (text: string) => !filter.trim() || text.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const rows = (key: string) => Array.isArray(data[key]) ? data[key].filter((item) => matches(JSON.stringify(item))) as Array<Record<string, unknown>> : [];
  const strings = (key: string) => Array.isArray(data[key]) ? data[key].filter((item): item is string => typeof item === "string" && matches(item)) : [];
  const chapters = rows("chapters");
  const keywords = rows("keywords");
  const concepts = rows("concepts");
  const terms = rows("terms");
  const formulas = rows("formulas");
  const tables = rows("tables");
  const nodes = rows("nodes");
  const edges = rows("edges");
  const gaps = rows("gaps");
  const cards = rows("cards");
  const questions = rows("questions");
  return <section className="mt-4 rounded-lg border border-border bg-canvas/40 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-[11px] font-semibold text-foreground">Generated result</h4>{pages.length ? <div className="flex flex-wrap gap-1">{pages.map((page) => <button key={page} type="button" onClick={() => onOpenPage(page)} className="rounded border border-primary/20 px-2 py-1 text-[9px] text-primary-soft">Open page {page}</button>)}</div> : null}</div>
    {tool === "summary" || tool === "chapter-summary" ? <div className="mt-3 space-y-3">{typeof data.summary_markdown === "string" ? <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground-secondary">{data.summary_markdown}</p> : null}{chapters.map((chapter, index) => <article key={`${String(chapter.title)}-${index}`} className="rounded border border-border p-3"><h5 className="text-xs font-semibold text-foreground">{String(chapter.title ?? "Chapter")}</h5><p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground-secondary">{String(chapter.summary_markdown ?? "")}</p>{Array.isArray(chapter.key_points) ? <ul className="mt-2 list-disc pl-4 text-[10px] text-foreground-muted">{chapter.key_points.map((point, pointIndex) => <li key={pointIndex}>{String(point)}</li>)}</ul> : null}</article>)}{strings("key_takeaways").length ? <div><h5 className="text-[10px] font-semibold text-foreground">Key takeaways</h5><ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-foreground-secondary">{strings("key_takeaways").map((item, index) => <li key={index}>{item}</li>)}</ul></div> : null}</div> : null}
    {tool === "keywords" ? <div className="mt-3 space-y-3">{keywords.map((item, index) => <article key={`${String(item.term)}-${index}`} className="rounded border border-border p-2.5"><div className="flex items-center justify-between gap-2"><h5 className="text-xs font-semibold text-foreground">{String(item.term)}</h5><Badge variant="secondary">{String(item.importance ?? "concept")}</Badge></div><p className="mt-1 text-[11px] leading-relaxed text-foreground-secondary">{String(item.explanation ?? "")}</p></article>)}{concepts.map((item, index) => <article key={`${String(item.name)}-${index}`} className="rounded border border-border p-2.5"><h5 className="text-xs font-semibold text-foreground">{String(item.name)}</h5><p className="mt-1 text-[11px] text-foreground-secondary">{String(item.description ?? "")}</p></article>)}</div> : null}
    {tool === "glossary" ? <div className="mt-3 space-y-2">{terms.map((item, index) => <details key={`${String(item.term)}-${index}`} className="rounded border border-border p-2.5"><summary className="cursor-pointer text-xs font-semibold text-foreground">{String(item.term)}</summary><p className="mt-2 text-[11px] text-foreground-secondary">{String(item.simple_definition ?? "")}</p><p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">{String(item.detailed_explanation ?? "")}</p></details>)}</div> : null}
    {tool === "formulas" ? <div className="mt-3 space-y-2">{formulas.map((item, index) => <article key={`${String(item.name)}-${index}`} className="rounded border border-border p-3"><h5 className="text-xs font-semibold text-foreground">{String(item.name)}</h5><code className="my-2 block rounded bg-canvas p-2 text-[11px] text-teal">{String(item.expression)}</code><p className="text-[11px] text-foreground-secondary">{String(item.meaning)}</p>{Array.isArray(item.variables) ? <ul className="mt-2 space-y-1 text-[10px] text-foreground-muted">{item.variables.map((variable, variableIndex) => <li key={variableIndex}>{String(recordOf(variable).symbol)}: {String(recordOf(variable).meaning)}</li>)}</ul> : null}</article>)}</div> : null}
    {tool === "tables" ? <div className="mt-3 space-y-3">{tables.map((item, index) => <div key={`${String(item.title)}-${index}`} className="overflow-auto rounded border border-border"><p className="p-2 text-xs font-semibold text-foreground">{String(item.title)}</p><table className="w-full border-collapse text-left text-[10px]"><thead><tr>{(Array.isArray(item.headers) ? item.headers : []).map((header, headerIndex) => <th key={headerIndex} className="border-y border-border bg-elevated px-2 py-1.5 text-foreground-secondary">{String(header)}</th>)}</tr></thead><tbody>{(Array.isArray(item.rows) ? item.rows : []).map((row, rowIndex) => <tr key={rowIndex}>{(Array.isArray(row) ? row : []).map((cell, cellIndex) => <td key={cellIndex} className="border-b border-border/70 px-2 py-1.5 text-foreground-secondary">{String(cell)}</td>)}</tr>)}</tbody></table></div>)}</div> : null}
    {tool === "concept-map" ? <ConceptMapOutput nodes={nodes} edges={edges} onOpenPage={onOpenPage} /> : null}
    {tool === "study-guide" ? <div className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-foreground-secondary">{typeof data.content_markdown === "string" ? data.content_markdown : JSON.stringify(value, null, 2)}</div> : null}
    {tool === "flashcards" ? <div className="mt-3 space-y-2">{cards.map((card, index) => <article key={`${String(card.front)}-${index}`} className="rounded border border-border p-2.5"><p className="text-xs font-semibold text-foreground">{String(card.front)}</p><p className="mt-1 text-[11px] text-foreground-secondary">{String(card.back)}</p></article>)}</div> : null}
    {tool === "practice" ? <div className="mt-3 space-y-2">{questions.map((question, index) => <article key={`${String(question.id)}-${index}`} className="rounded border border-border p-2.5"><p className="text-xs text-foreground">{index + 1}. {String(question.prompt)}</p><p className="mt-1 text-[10px] text-foreground-muted">Source pages: {Array.isArray(question.source_page_numbers) ? question.source_page_numbers.join(", ") : "—"}</p></article>)}<Link className="mt-2 inline-block text-[11px] text-primary-soft" to="/quizzes">Open generated quiz in Adaptive Quizzes</Link></div> : null}
    {tool === "ask" ? <div className="mt-3"><p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground-secondary">{String(data.answer_markdown ?? "")}</p>{data.sufficient_information === false ? <p className="mt-2 text-[10px] text-warning">The source did not contain enough evidence to support a complete answer.</p> : null}</div> : null}
    {tool === "compare" ? <div className="mt-3 space-y-2"><p className="text-xs leading-relaxed text-foreground-secondary">{String(data.summary ?? "")}</p>{strings("similarities").map((item, index) => <p key={`s-${index}`} className="rounded bg-teal/5 p-2 text-[11px] text-foreground-secondary">Shared: {item}</p>)}{Array.isArray(data.differences) ? data.differences.map((item, index) => <article key={`d-${index}`} className="rounded border border-border p-2.5"><h5 className="text-[11px] font-semibold text-foreground">{String(recordOf(item).aspect)}</h5><p className="mt-1 text-[10px] text-foreground-secondary">Document A: {String(recordOf(item).doc_a)}</p><p className="mt-1 text-[10px] text-foreground-secondary">Document B: {String(recordOf(item).doc_b)}</p></article>) : null}</div> : null}
    {tool === "exam-prep" ? <div className="mt-3 space-y-3"><div><h5 className="text-[10px] font-semibold text-foreground">Key concepts</h5><ul className="mt-1 list-disc pl-4 text-[11px] text-foreground-secondary">{strings("key_concepts").map((item, index) => <li key={index}>{item}</li>)}</ul></div><p className="whitespace-pre-wrap text-[11px] leading-relaxed text-foreground-secondary">{String(data.revision_notes ?? "")}</p>{strings("practice_prompts").map((item, index) => <p key={index} className="rounded bg-elevated p-2 text-[11px] text-foreground-secondary">Practice: {item}</p>)}</div> : null}
    {tool === "explain" ? <div className="mt-3 space-y-2"><p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground-secondary">{String(data.explanation_markdown ?? "")}</p><ul className="list-disc pl-4 text-[11px] text-foreground-muted">{strings("key_points").map((item, index) => <li key={index}>{item}</li>)}</ul></div> : null}
    {tool === "gaps" ? <div className="mt-3 space-y-2"><p className="text-[11px] leading-relaxed text-foreground-secondary">{String(data.coverage_summary ?? "")}</p>{gaps.map((item, index) => <article key={index} className="rounded border border-border p-2.5"><h5 className="text-xs font-semibold text-foreground">{String(item.topic)}</h5><p className="mt-1 text-[11px] text-foreground-secondary">{String(item.description)}</p><p className="mt-1 text-[10px] text-foreground-muted">Evidence: {String(item.evidence)}</p></article>)}</div> : null}
    {!(tool === "summary" || tool === "chapter-summary" || tool === "keywords" || tool === "glossary" || tool === "formulas" || tool === "tables" || tool === "concept-map" || tool === "study-guide" || tool === "flashcards" || tool === "practice" || tool === "ask" || tool === "compare" || tool === "exam-prep" || tool === "explain" || tool === "gaps") ? <pre className="mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-foreground-secondary">{JSON.stringify(value, null, 2)}</pre> : null}
  </section>;
}

function ConceptMapOutput({ nodes, edges, onOpenPage }: { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; onOpenPage: (page: number) => void }) {
  const [focusedNode, setFocusedNode] = useState("");
  const selected = nodes.find((node) => node.id === focusedNode);
  return <div className="mt-3"><div className="flex flex-wrap gap-2">{nodes.map((node, index) => <button key={`${String(node.id)}-${index}`} type="button" aria-pressed={focusedNode === node.id} onClick={() => setFocusedNode(String(node.id))} className={`rounded-full border px-3 py-1.5 text-[10px] ${focusedNode === node.id ? "border-primary/50 bg-primary/10 text-primary-soft" : "border-border text-foreground-secondary"}`}>{String(node.label)}</button>)}</div>{selected ? <article className="mt-3 rounded border border-border p-3"><h5 className="text-xs font-semibold text-foreground">{String(selected.label)}</h5><p className="mt-1 text-[11px] text-foreground-secondary">{String(selected.description ?? "")}</p>{Array.isArray(selected.pages) ? <div className="mt-2 flex gap-1">{selected.pages.map((page) => <button key={String(page)} type="button" onClick={() => onOpenPage(Number(page))} className="rounded border border-primary/20 px-2 py-1 text-[9px] text-primary-soft">Open page {String(page)}</button>)}</div> : null}</article> : null}<h5 className="mt-4 text-[10px] font-semibold text-foreground">Relationships</h5><ul className="mt-1 space-y-1 text-[10px] text-foreground-muted">{edges.map((edge, index) => <li key={index}>{String(edge.source)} — {String(edge.relation)} → {String(edge.target)}</li>)}</ul></div>;
}

export function ConnectedDashboard() {
  const overview = useQuery({ queryKey: ["api", "analytics", "overview"], queryFn: () => getAnalyticsOverview() });
  const docs = useQuery({ queryKey: ["api", "documents"], queryFn: () => listDocuments() });
  const subjects = useQuery({ queryKey: ["api", "subjects"], queryFn: () => listSubjects() });
  const tasks = useQuery({ queryKey: ["api", "revision"], queryFn: () => getRevisionBuckets() });
  const weaknesses = useQuery({ queryKey: ["api", "weak-topics"], queryFn: () => getWeakTopics() });
  const latestDocs = [...(docs.data ?? [])].slice(0, 4);
  const dueCount = (tasks.data?.overdue.length ?? 0) + (tasks.data?.due_today.length ?? 0);
  const activity = overview.data;
  return <div className="space-y-4">
    <PageHeading eyebrow="Learning command center" title="Your learning workspace" description="Live counts and recommendations from your account. Metrics remain empty until you record real study and assessment activity." />
    <QueryStatus loading={overview.isLoading || docs.isLoading || subjects.isLoading || tasks.isLoading} error={overview.error || docs.error || subjects.error || tasks.error} />
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <Metric label="Documents" value={docs.data?.length ?? "—"} detail="In your private library" />
      <Metric label="Subjects" value={subjects.data?.length ?? "—"} detail="Across your account" />
      <Metric label="Quizzes completed" value={activity?.quizzes_completed ?? "—"} detail="Submitted and graded" />
      <Metric label="Revisions due" value={tasks.isSuccess ? dueCount : "—"} detail="Overdue and due today" />
      <Metric label="Mastery" value={activity?.has_activity ? `${Math.round(activity.overall_mastery_score)}%` : "—"} detail="From assessed topics" />
      <Metric label="Accuracy" value={activity?.has_activity ? `${Math.round(activity.average_accuracy_percent)}%` : "—"} detail="From graded answers" />
      <Metric label="Study time" value={activity?.has_activity ? `${activity.total_study_minutes} min` : "—"} detail="Recorded learning sessions" />
      <Metric label="Weak topics" value={weaknesses.data?.length ?? "—"} detail="Based on assessment evidence" />
    </div>
    <div className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
      <section className={panelClass}>
        <div className="panel-head px-4"><h3 className="font-heading text-[13px] font-bold text-foreground">Continue learning</h3><Link className="text-[11px] text-primary-soft" to="/library">Open library</Link></div>
        <div className="divide-y divide-border/70">{latestDocs.length ? latestDocs.map((doc) => <div key={doc.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate text-xs font-semibold text-foreground">{doc.title}</p><p className="mt-1 text-[10px] text-foreground-muted">{doc.original_filename} · {doc.processing_status}</p></div><Link className="shrink-0 text-[11px] text-primary-soft" to={`/studio?doc=${encodeURIComponent(doc.id)}`}>Open Studio</Link></div>) : <p className="px-4 py-8 text-center text-xs text-foreground-muted">No documents in your library yet.</p>}</div>
      </section>
      <section className={panelClass}>
        <div className="panel-head px-4"><h3 className="font-heading text-[13px] font-bold text-foreground">Next steps</h3></div>
        <div className="space-y-2.5 p-4"><Link className="block rounded-lg border border-border p-3 text-xs text-foreground hover:border-primary/40" to="/library">Upload study material</Link><Link className="block rounded-lg border border-border p-3 text-xs text-foreground hover:border-primary/40" to="/quizzes">Build an assessment from processed material</Link><Link className="block rounded-lg border border-border p-3 text-xs text-foreground hover:border-primary/40" to="/revision">Review upcoming revisions ({dueCount})</Link></div>
      </section>
    </div>
  </div>;
}

const toolActionIds = new Set<string>(["summary", "keywords", "glossary", "formulas", "concept-map", "tables", "study-guide", "flashcards", "knowledge-gaps", "exam-prep", "chapter-summary", "gaps"]);

export function ConnectedLearningStudio() {
  const [searchParams, setSearchParams] = useSearchParams();
  const docsQuery = useQuery({ queryKey: ["api", "documents"], queryFn: () => listDocuments() });
  const documents = docsQuery.data ?? [];
  const selectedDocumentId = searchParams.get("doc") || documents[0]?.id || "";
  const selectedTool = (searchParams.get("tool") || "summary") as IntelligenceToolId;
  const detailQuery = useQuery({ queryKey: ["api", "document", selectedDocumentId], queryFn: () => getDocumentDetail(selectedDocumentId), enabled: Boolean(selectedDocumentId) });
  const document = detailQuery.data?.document ?? documents.find((item) => item.id === selectedDocumentId) ?? null;
  const textQuery = useQuery({ queryKey: ["api", "document-text", selectedDocumentId], queryFn: () => getDocumentText(selectedDocumentId), enabled: Boolean(document && document.file_type !== "pdf" && document.processing_status === "completed") });
  const flashcardsQuery = useQuery({ queryKey: ["api", "flashcards", selectedDocumentId], queryFn: () => listDocumentFlashcards(selectedDocumentId), enabled: Boolean(selectedDocumentId && selectedTool === "flashcards") });
  const guideQuery = useQuery({ queryKey: ["api", "study-guide", selectedDocumentId], queryFn: async () => {
    try { return await getStudyGuide(selectedDocumentId); }
    catch (error) { if (error instanceof ApiClientError && error.status === 404) return null; throw error; }
  }, enabled: Boolean(selectedDocumentId && selectedTool === "study-guide") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<DocumentItem | null>(null);
  const [readerPage, setReaderPage] = useState(1);
  const [summaryFormat, setSummaryFormat] = useState<"short" | "medium" | "detailed">("medium");
  const [scopeType, setScopeType] = useState<"full" | "chapter" | "topic">("full");
  const [scopeId, setScopeId] = useState("");
  const [count, setCount] = useState(8);
  const [question, setQuestion] = useState("");
  const [passage, setPassage] = useState("");
  const [style, setStyle] = useState<"simpler" | "example" | "exam" | "deeper">("simpler");
  const [otherDocumentId, setOtherDocumentId] = useState("");
  const [quizDifficulty, setQuizDifficulty] = useState<"easy" | "medium" | "hard" | "adaptive">("adaptive");
  const [quizType, setQuizType] = useState<"mixed" | "mcq" | "short_answer">("mixed");
  const [guideTitle, setGuideTitle] = useState("");
  const [guideText, setGuideText] = useState("");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [revealed, setRevealed] = useState<string[]>([]);
  const [editCard, setEditCard] = useState<FlashcardRecord | null>(null);
  const [answerPageText, setAnswerPageText] = useState("");
  const [outputFilter, setOutputFilter] = useState("");
  const queryClient = useQueryClient();

  useEffect(() => {
    if (guideQuery.data) {
      setGuideTitle(guideQuery.data.title);
      setGuideText(guideQuery.data.content_markdown);
    }
  }, [guideQuery.data]);

  const changeParam = (key: "doc" | "tool", value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(key, value);
    setSearchParams(next);
    setResult(null);
    setError(null);
  };
  const runAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!document) return;
    setBusy(true); setError(null); setResult(null);
    try {
      let data: unknown;
      if (toolActionIds.has(selectedTool)) {
        const backendTool = selectedTool === "gaps" ? "knowledge-gaps" : selectedTool;
        data = await generateDocumentTool(document.id, backendTool, {
          count,
          summary_format: summaryFormat,
          scope_type: scopeType,
          scope_id: scopeType === "full" ? null : scopeId,
        });
      } else if (selectedTool === "ask") {
        data = await askDocument(document.id, question);
      } else if (selectedTool === "explain") {
        data = await explainDocumentPassage(document.id, passage, style);
      } else if (selectedTool === "compare") {
        data = await compareDocuments(document.id, otherDocumentId);
      } else if (selectedTool === "practice") {
        data = await generateQuiz({ subject_id: document.subject_id, document_id: document.id, difficulty: quizDifficulty, quiz_type: quizType, question_count: count });
      } else {
        throw new Error("This tool is not available from the connected workspace.");
      }
      setResult(data);
      if (selectedTool === "study-guide" && data && typeof data === "object") {
        const guide = data as Partial<StudyGuideRecord>;
        if (guide.title) setGuideTitle(guide.title);
        if (guide.content_markdown) setGuideText(guide.content_markdown);
      }
      if (selectedTool === "flashcards") await queryClient.invalidateQueries({ queryKey: ["api", "flashcards", selectedDocumentId] });
    } catch (actionError) { setError(asMessage(actionError)); }
    finally { setBusy(false); }
  };

  const saveGuide = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!document) return;
    setBusy(true); setError(null);
    try { const saved = await saveStudyGuide(document.id, { title: guideTitle, content_markdown: guideText }); setResult(saved); await queryClient.invalidateQueries({ queryKey: ["api", "study-guide", document.id] }); }
    catch (saveError) { setError(asMessage(saveError)); }
    finally { setBusy(false); }
  };
  const saveCard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!document) return;
    setBusy(true); setError(null);
    try {
      if (editCard) await updateDocumentFlashcard(editCard.id, front, back);
      else await createDocumentFlashcard(document.id, front, back);
      setFront(""); setBack(""); setEditCard(null);
      await queryClient.invalidateQueries({ queryKey: ["api", "flashcards", document.id] });
    } catch (saveError) { setError(asMessage(saveError)); }
    finally { setBusy(false); }
  };
  const selectedToolInfo = INTELLIGENCE_TOOLS.find((tool) => tool.id === selectedTool) ?? INTELLIGENCE_TOOLS[0];
  const topics = detailQuery.data?.topics ?? [];
  const chapters = detailQuery.data?.chapters ?? [];
  const flashcards = flashcardsQuery.data ?? [];
  const canGenerate = Boolean(document && document.processing_status === "completed");

  return <div className="space-y-4">
    <PageHeading eyebrow="Document intelligence" title="Learning Studio" description="Run grounded analysis against processed documents. Generated results are saved by the backend; tools remain unavailable until the selected document finishes processing." />
    <QueryStatus loading={docsQuery.isLoading} error={docsQuery.error} />
    {!documents.length ? <section className={`${panelClass} p-6 text-center`}><h3 className="font-heading text-sm font-bold text-foreground">No documents yet</h3><p className="mt-1 text-xs text-foreground-secondary">Upload a PDF, PPTX or DOCX in My Library. Processing must finish before AI tools can run.</p><Link className="mt-3 inline-block text-xs text-primary-soft" to="/library">Open My Library</Link></section> : <>
      <div className="grid gap-3 xl:grid-cols-[220px_minmax(0,1fr)_260px]">
        <aside className={`${panelClass} p-3.5`}>
          <label className="mb-1 block text-[10px] font-semibold uppercase text-foreground-muted" htmlFor="studio-document">Source document</label>
          <select id="studio-document" className={inputClass} value={selectedDocumentId} onChange={(event) => changeParam("doc", event.target.value)}>{documents.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
          <div className="mt-3 space-y-1">{INTELLIGENCE_TOOLS.map((tool) => <button key={tool.id} type="button" onClick={() => changeParam("tool", tool.id)} className={`block w-full rounded-lg px-2.5 py-2 text-left text-[11px] ${selectedTool === tool.id ? "bg-primary/15 text-primary-soft" : "text-foreground-secondary hover:bg-elevated"}`}>{tool.label}</button>)}</div>
        </aside>
        <main className={`${panelClass} p-4`}>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-heading text-sm font-bold text-foreground">{selectedToolInfo.label}</h3><p className="mt-1 text-[11px] text-foreground-secondary">{selectedToolInfo.description}</p></div><Badge variant={canGenerate ? "success" : "warning"}>{document?.processing_status ?? "Loading"}</Badge></div>
          {document?.file_type === "pdf" ? <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => { setPreviewDocument(document); setPreviewOpen(true); }}>Read original PDF</Button> : document ? <section className="mt-3 rounded-lg border border-border p-3"><p className="mb-2 text-[11px] font-semibold text-foreground">Extracted document text</p><QueryStatus loading={textQuery.isLoading} error={textQuery.error} />{(textQuery.data?.items ?? []).slice(0, 20).map((chunk) => <article key={chunk.id} className="border-t border-border/70 py-2"><p className="text-[10px] font-semibold text-primary-soft">Page / slide {chunk.page_number}</p><p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground-secondary">{chunk.content}</p></article>)}</section> : null}
          {selectedTool === "summary" || selectedTool === "chapter-summary" ? <div className="mt-4 grid gap-2 sm:grid-cols-3"><label className="text-[10px] text-foreground-muted">Length<select className={inputClass} value={summaryFormat} onChange={(event) => setSummaryFormat(event.target.value as typeof summaryFormat)}><option value="short">Short</option><option value="medium">Medium</option><option value="detailed">Detailed</option></select></label><label className="text-[10px] text-foreground-muted">Scope<select className={inputClass} value={scopeType} onChange={(event) => { setScopeType(event.target.value as typeof scopeType); setScopeId(""); }}><option value="full">Full document</option><option value="chapter">Chapter</option><option value="topic">Topic</option></select></label>{scopeType !== "full" ? <label className="text-[10px] text-foreground-muted">{scopeType}<select className={inputClass} value={scopeId} onChange={(event) => setScopeId(event.target.value)}><option value="">Choose {scopeType}</option>{scopeType === "chapter" ? chapters.map((item) => <option key={item.id} value={item.id}>{item.title}</option>) : topics.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}</div> : null}
          {selectedTool === "flashcards" ? <div className="mt-3 flex items-end gap-2"><label className="text-[10px] text-foreground-muted">AI card count<input className={inputClass} type="number" min={1} max={20} value={count} onChange={(event) => setCount(Number(event.target.value))} /></label><p className="pb-2 text-[10px] text-foreground-muted">Generation and manual cards are stored on your account.</p></div> : null}
          {selectedTool === "practice" ? <div className="mt-3 grid gap-2 sm:grid-cols-3"><label className="text-[10px] text-foreground-muted">Difficulty<select className={inputClass} value={quizDifficulty} onChange={(event) => setQuizDifficulty(event.target.value as typeof quizDifficulty)}><option value="adaptive">Adaptive</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="text-[10px] text-foreground-muted">Question type<select className={inputClass} value={quizType} onChange={(event) => setQuizType(event.target.value as typeof quizType)}><option value="mixed">Mixed</option><option value="mcq">Multiple choice</option><option value="short_answer">Short answer</option></select></label><label className="text-[10px] text-foreground-muted">Count<input className={inputClass} type="number" min={1} max={50} value={count} onChange={(event) => setCount(Number(event.target.value))} /></label></div> : null}
          {selectedTool === "ask" ? <label className="mt-3 block text-[10px] text-foreground-muted">Question<textarea className={`${inputClass} mt-1 min-h-20 py-2`} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1200} /></label> : null}
          {selectedTool === "explain" ? <><label className="mt-3 block text-[10px] text-foreground-muted">Selected passage<textarea className={`${inputClass} mt-1 min-h-24 py-2`} value={passage} onChange={(event) => setPassage(event.target.value)} maxLength={6000} /></label><label className="mt-2 block text-[10px] text-foreground-muted">Explanation style<select className={inputClass} value={style} onChange={(event) => setStyle(event.target.value as typeof style)}><option value="simpler">Simpler wording</option><option value="example">With an example</option><option value="exam">Exam focused</option><option value="deeper">More detail</option></select></label></> : null}
          {selectedTool === "compare" ? <label className="mt-3 block text-[10px] text-foreground-muted">Compare with<select className={inputClass} value={otherDocumentId} onChange={(event) => setOtherDocumentId(event.target.value)}><option value="">Choose another document</option>{documents.filter((item) => item.id !== selectedDocumentId).map((item) => <option key={item.id} value={item.id}>{item.title} · {item.processing_status}</option>)}</select></label> : null}
          {selectedTool === "study-guide" && document ? <form onSubmit={saveGuide} className="mt-3 space-y-2"><label className="block text-[10px] text-foreground-muted">Title<input className={inputClass} value={guideTitle} onChange={(event) => setGuideTitle(event.target.value)} maxLength={200} /></label><label className="block text-[10px] text-foreground-muted">Editable study guide<textarea className={`${inputClass} min-h-36 py-2`} value={guideText} onChange={(event) => setGuideText(event.target.value)} maxLength={60000} /></label><div className="flex flex-wrap gap-2"><Button size="sm" type="submit" disabled={busy || !guideText.trim()}>Save study guide</Button><Button size="sm" type="button" variant="secondary" disabled={!guideText.trim()} onClick={() => downloadMarkdown(guideTitle || document.title, guideText)}>Export Markdown</Button></div></form> : null}
          {selectedTool === "flashcards" && document ? <form onSubmit={saveCard} className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-[10px] text-foreground-muted">Front<input className={inputClass} value={front} onChange={(event) => setFront(event.target.value)} maxLength={400} required /></label><label className="text-[10px] text-foreground-muted">Back<input className={inputClass} value={back} onChange={(event) => setBack(event.target.value)} maxLength={2000} required /></label><Button className="sm:col-span-2" size="sm" type="submit" disabled={busy}>{editCard ? "Update card" : "Add flashcard"}</Button></form> : null}
          {selectedTool !== "study-guide" && selectedTool !== "flashcards" ? <form onSubmit={runAction} className="mt-3"><Button size="sm" type="submit" disabled={busy || !canGenerate || (scopeType !== "full" && (selectedTool === "summary" || selectedTool === "chapter-summary") && !scopeId) || (selectedTool === "ask" && question.trim().length < 2) || (selectedTool === "explain" && passage.trim().length < 10) || (selectedTool === "compare" && !otherDocumentId)}>{busy ? "Working…" : selectedTool === "practice" ? "Generate practice quiz" : selectedTool === "ask" ? "Ask this document" : selectedTool === "explain" ? "Explain passage" : selectedTool === "compare" ? "Compare documents" : selectedTool === "chapter-summary" ? "Generate chapter summary" : selectedTool === "exam-prep" ? "Build exam prep" : "Generate from document"}</Button></form> : selectedTool === "study-guide" ? <Button className="mt-2" size="sm" type="button" disabled={busy || !canGenerate} onClick={() => { void (async () => { setBusy(true); setError(null); try { const data = await generateDocumentTool(selectedDocumentId, "study-guide"); setResult(data); const guide = data as Partial<StudyGuideRecord>; setGuideTitle(guide.title ?? "Study guide"); setGuideText(guide.content_markdown ?? ""); await queryClient.invalidateQueries({ queryKey: ["api", "study-guide", selectedDocumentId] }); } catch (cause) { setError(asMessage(cause)); } finally { setBusy(false); } })(); }}>{busy ? "Generating…" : "Generate study guide"}</Button> : <Button className="mt-2" size="sm" type="button" disabled={busy || !canGenerate} onClick={() => { void (async () => { setBusy(true); setError(null); try { setResult(await generateDocumentTool(selectedDocumentId, "flashcards", { count })); await queryClient.invalidateQueries({ queryKey: ["api", "flashcards", selectedDocumentId] }); } catch (cause) { setError(asMessage(cause)); } finally { setBusy(false); } })(); }}>{busy ? "Generating…" : "Generate flashcards"}</Button>}
          {error ? <div className="mt-3"><Notice>{error}</Notice></div> : null}
          {result ? <><label className="mt-4 block text-[10px] text-foreground-muted">Filter result<input className={inputClass} value={outputFilter} onChange={(event) => setOutputFilter(event.target.value)} placeholder="Filter terms or result text" /></label><InsightOutputView tool={selectedTool} value={result} filter={outputFilter} onOpenPage={(page) => { setReaderPage(page); if (document?.file_type === "pdf") { setPreviewDocument(document); setPreviewOpen(true); } else setError(`Open the extracted text at page ${page} above.`); }} /></> : null}
          {selectedTool === "flashcards" ? <section className="mt-4 space-y-2"><div className="flex items-center justify-between"><h4 className="text-xs font-semibold text-foreground">Saved cards</h4><span className="meta">{flashcards.length} cards</span></div><QueryStatus loading={flashcardsQuery.isLoading} error={flashcardsQuery.error} />{flashcards.map((card) => <article key={card.id} className="rounded-lg border border-border p-3"><p className="text-xs font-semibold text-foreground">{card.front}</p>{revealed.includes(card.id) ? <p className="mt-2 whitespace-pre-wrap text-xs text-foreground-secondary">{card.back}</p> : null}<div className="mt-2 flex gap-2"><Button size="sm" variant="secondary" onClick={() => setRevealed((items) => items.includes(card.id) ? items.filter((id) => id !== card.id) : [...items, card.id])}>{revealed.includes(card.id) ? "Hide answer" : "Reveal answer"}</Button><Button size="sm" variant="ghost" onClick={() => { setEditCard(card); setFront(card.front); setBack(card.back); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => { void deleteDocumentFlashcard(card.id).then(() => queryClient.invalidateQueries({ queryKey: ["api", "flashcards", selectedDocumentId] })).catch((cause) => setError(asMessage(cause))); }}>Delete</Button></div></article>)}</section> : null}
          {selectedTool === "explain" && answerPageText ? <p className="mt-2 text-[10px] text-foreground-muted">Passage selected from the PDF reader and ready to explain.</p> : null}
        </main>
        <aside className="space-y-3">
          <section className={`${panelClass} p-3.5`}><h3 className="font-heading text-xs font-bold text-foreground">Source context</h3><p className="mt-2 text-[11px] text-foreground-secondary">{document?.title ?? "Select a document"}</p><p className="mt-1 text-[10px] text-foreground-muted">{document?.file_type.toUpperCase()} · {document?.page_count ?? "—"} pages · {detailQuery.data?.topics.length ?? 0} processed topics</p>{document?.processing_status !== "completed" ? <p className="mt-2 text-[10px] text-warning">AI actions unlock after document processing completes.</p> : null}</section>
          <section className={`${panelClass} p-3.5`}><h3 className="font-heading text-xs font-bold text-foreground">Stored intelligence</h3><QueryStatus loading={detailQuery.isLoading} error={detailQuery.error} /><dl className="mt-2 space-y-1 text-[10px]"><div className="flex justify-between"><dt className="text-foreground-muted">Chapters</dt><dd className="text-foreground">{detailQuery.data?.chapters.length ?? "—"}</dd></div><div className="flex justify-between"><dt className="text-foreground-muted">Topics</dt><dd className="text-foreground">{detailQuery.data?.topics.length ?? "—"}</dd></div><div className="flex justify-between"><dt className="text-foreground-muted">Chunk count</dt><dd className="text-foreground">{String((detailQuery.data as unknown as { chunk_count?: number } | undefined)?.chunk_count ?? "—")}</dd></div></dl></section>
          <Link className="block rounded-lg border border-border px-3 py-2 text-[11px] text-primary-soft" to="/tutor">Open Socratic Tutor</Link>
          <Link className="block rounded-lg border border-border px-3 py-2 text-[11px] text-primary-soft" to="/quizzes">Open Adaptive Quizzes</Link>
        </aside>
      </div>
      {previewDocument ? <PdfPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} documentId={previewDocument.id} filename={previewDocument.original_filename} initialPage={readerPage} onPassageSelected={(text) => { setPassage(text); setAnswerPageText(text); changeParam("tool", "explain"); }} /> : null}
    </>}
  </div>;
}

export function ConnectedTutor() {
  const queryClient = useQueryClient();
  const subjectsQuery = useQuery({ queryKey: ["api", "subjects"], queryFn: () => listSubjects() });
  const docsQuery = useQuery({ queryKey: ["api", "documents"], queryFn: () => listDocuments() });
  const sessionsQuery = useQuery({ queryKey: ["api", "tutor-sessions"], queryFn: () => listTutorSessions() });
  const [searchParams] = useSearchParams();
  const [subjectId, setSubjectId] = useState(searchParams.get("subject") ?? "");
  const [documentId, setDocumentId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [mode, setMode] = useState<TutorMode>("socratic");
  const [sessionId, setSessionId] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [streamedReply, setStreamedReply] = useState("");
  const [streamStopped, setStreamStopped] = useState(false);
  const streamController = useRef<AbortController | null>(null);
  const detail = useQuery({ queryKey: ["api", "document", documentId], queryFn: () => getDocumentDetail(documentId), enabled: Boolean(documentId) });
  const sessionQuery = useQuery({ queryKey: ["api", "tutor-session", sessionId], queryFn: () => getTutorSession(sessionId), enabled: Boolean(sessionId) });
  const activeSession = sessionQuery.data?.session;
  const messages = sessionQuery.data?.messages ?? [];
  const docsForSubject = (docsQuery.data ?? []).filter((item) => !subjectId || item.subject_id === subjectId);

  useEffect(() => () => streamController.current?.abort(), []);

  useEffect(() => {
    if (documentId) {
      const doc = (docsQuery.data ?? []).find((item) => item.id === documentId);
      if (doc) setSubjectId(doc.subject_id);
    }
  }, [documentId, docsQuery.data]);
  const invalidateTutor = async (id = sessionId) => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["api", "tutor-session", id] }), queryClient.invalidateQueries({ queryKey: ["api", "tutor-sessions"] })]);
  };
  const startSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!subjectId) return;
    setBusy(true); setError(null);
    try {
      const started = await createTutorSession({ subject_id: subjectId, document_id: documentId || null, topic_id: topicId || null, mode });
      setSessionId(started.session.id);
      await invalidateTutor(started.session.id);
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!sessionId || !draft.trim()) return;
    const content = draft.trim();
    const controller = new AbortController();
    streamController.current = controller;
    setBusy(true); setError(null); setStreamStopped(false); setPendingPrompt(content); setStreamedReply("");
    try {
      await streamTutorMessage(sessionId, content, {
        signal: controller.signal,
        callbacks: { onDelta: (text) => setStreamedReply((current) => current + text) },
      });
      setDraft("");
    } catch (cause) {
      if (controller.signal.aborted) setStreamStopped(true);
      else setError(asMessage(cause));
    } finally {
      streamController.current = null;
      setBusy(false); setPendingPrompt(""); setStreamedReply("");
      await invalidateTutor();
    }
  };
  const hint = async (level?: number) => {
    if (!sessionId) return;
    setBusy(true); setError(null);
    try { await requestTutorHint(sessionId, level); await invalidateTutor(); }
    catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const resume = (session: TutorSession) => { streamController.current?.abort(); setSessionId(session.id); setMode(session.mode); setSubjectId(session.subject_id); setDocumentId(session.document_id ?? ""); setTopicId(session.topic_id ?? ""); setError(null); setPendingPrompt(""); setStreamedReply(""); };

  return <div className="space-y-4">
    <PageHeading eyebrow="Guided learning" title="Socratic AI Tutor" description="Start or resume a saved conversation grounded in your processed source material. Tutor replies stream from the configured AI provider and are saved when complete." />
    <QueryStatus loading={subjectsQuery.isLoading || docsQuery.isLoading || sessionsQuery.isLoading} error={subjectsQuery.error || docsQuery.error || sessionsQuery.error} />
    <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <section className={`${panelClass} p-4`}><h3 className="font-heading text-xs font-bold text-foreground">Start a session</h3><form className="mt-3 space-y-2.5" onSubmit={startSession}><label className="block text-[10px] text-foreground-muted">Subject<select className={inputClass} required value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setDocumentId(""); setTopicId(""); }}><option value="">Choose subject</option>{(subjectsQuery.data ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label className="block text-[10px] text-foreground-muted">Source document<select className={inputClass} value={documentId} onChange={(event) => { setDocumentId(event.target.value); setTopicId(""); }}><option value="">No document</option>{docsForSubject.map((doc) => <option key={doc.id} value={doc.id}>{doc.title} · {doc.processing_status}</option>)}</select></label>{detail.data?.topics.length ? <label className="block text-[10px] text-foreground-muted">Topic<select className={inputClass} value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">Any topic</option>{detail.data.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label> : null}<div className="grid grid-cols-3 gap-1">{modes.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => setMode(item.id)} className={`rounded-lg border px-2 py-2 text-[10px] ${mode === item.id ? "border-primary/40 bg-primary/10 text-primary-soft" : "border-border text-foreground-secondary"}`}>{item.label}</button>)}</div><Button type="submit" size="sm" className="w-full" disabled={busy || !subjectId}>{busy ? "Starting…" : "Create session"}</Button></form></section>
        <section className={`${panelClass} p-3.5`}><h3 className="font-heading text-xs font-bold text-foreground">Saved sessions</h3><div className="mt-2 max-h-60 space-y-1 overflow-auto">{(sessionsQuery.data ?? []).map((session) => <button key={session.id} type="button" onClick={() => resume(session)} className={`block w-full rounded-lg px-2.5 py-2 text-left ${sessionId === session.id ? "bg-primary/10" : "hover:bg-elevated"}`}><span className="block truncate text-[11px] font-semibold text-foreground">{session.title}</span><span className="text-[10px] text-foreground-muted">{session.mode.replaceAll("_", " ")} · {session.status}</span></button>)}{!sessionsQuery.data?.length ? <p className="text-[10px] text-foreground-muted">No saved sessions.</p> : null}</div></section>
      </aside>
      <section className={`${panelClass} flex min-h-[520px] flex-col`}>
        <div className="panel-head px-4"><h3 className="font-heading text-xs font-bold text-foreground">{activeSession?.title ?? "Tutor conversation"}</h3><Badge variant={activeSession ? "success" : "secondary"}>{activeSession?.understanding_level ?? "No session"}</Badge></div>
        {error ? <div className="px-4 pt-3"><Notice>{error}</Notice></div> : null}
        <QueryStatus loading={sessionQuery.isLoading} error={sessionQuery.error} />
        <div className="flex-1 space-y-3 overflow-auto p-4">{messages.map((message) => <TutorMessageView key={message.id} message={message} />)}{pendingPrompt ? <article className="ml-auto max-w-[90%] rounded-xl border border-primary/25 bg-primary/5 p-3"><p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-foreground-muted">You · sending</p><p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">{pendingPrompt}</p></article> : null}{busy ? <article className="max-w-[90%] rounded-xl border border-border bg-elevated/60 p-3"><p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-foreground-muted">Tutor · streaming</p><p aria-live="polite" className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">{streamedReply || "Thinking…"}</p></article> : null}{streamStopped ? <Notice tone="info">Generation stopped. The partial reply was not saved; your message remains in the composer.</Notice> : null}{!messages.length && !pendingPrompt ? <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-foreground-muted">Choose a subject and create a session. With no selected document, the tutor has no source material to cite.</div> : null}</div>
        {activeSession ? <div className="border-t border-border p-3"><div className="mb-2 flex flex-wrap gap-1.5"><Button size="sm" variant="secondary" disabled={busy || !messages.some((message) => message.role === "student")} onClick={() => void hint()}>Next hint</Button><Button size="sm" variant="secondary" disabled={busy || !messages.some((message) => message.role === "student")} onClick={() => void hint(3)}>Step-by-step explanation</Button></div><form onSubmit={send} className="flex items-end gap-2"><textarea aria-label="Tutor message" className={`${inputClass} min-h-14 flex-1 py-2`} value={draft} onChange={(event) => { setDraft(event.target.value); setStreamStopped(false); }} maxLength={4000} placeholder="Share your reasoning or ask a question…" /><Button type="submit" disabled={busy || !draft.trim()}>{busy ? "Sending…" : "Send"}</Button>{busy ? <Button type="button" variant="secondary" onClick={() => streamController.current?.abort()}>Stop</Button> : null}</form></div> : null}
      </section>
    </div>
  </div>;
}

function TutorMessageView({ message }: { message: TutorMessage }) {
  return <article className={`max-w-[90%] rounded-xl border p-3 ${message.role === "student" ? "ml-auto border-primary/25 bg-primary/5" : "border-border bg-elevated/60"}`}><p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-foreground-muted">{message.role === "student" ? "You" : message.is_hint ? `Tutor · hint ${message.hint_level}` : "Tutor"}</p><p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">{message.content}</p>{message.source_citations?.length ? <div className="mt-2 flex flex-wrap gap-1">{message.source_citations.map((citation, index) => <span key={`${citation.page_number}-${index}`} className="rounded bg-canvas px-2 py-1 text-[9px] text-primary-soft">Page {citation.page_number}</span>)}</div> : null}</article>;
}

export function ConnectedQuizzes() {
  const queryClient = useQueryClient();
  const subjectsQuery = useQuery({ queryKey: ["api", "subjects"], queryFn: () => listSubjects() });
  const docsQuery = useQuery({ queryKey: ["api", "documents"], queryFn: () => listDocuments() });
  const [searchParams] = useSearchParams();
  const [subjectId, setSubjectId] = useState(searchParams.get("subject") ?? "");
  const [documentId, setDocumentId] = useState("");
  const [topicId, setTopicId] = useState(searchParams.get("topic") ?? "");
  const [difficulty, setDifficulty] = useState<"adaptive" | "easy" | "medium" | "hard">("adaptive");
  const [quizType, setQuizType] = useState<"mixed" | "mcq" | "short_answer">("mixed");
  const [count, setCount] = useState(10);
  const [generated, setGenerated] = useState<GeneratedQuiz | null>(null);
  const [attempt, setAttempt] = useState<{ attempt: QuizAttempt; questions: GeneratedQuiz["questions"] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [result, setResult] = useState<EvaluatedQuizResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyQuizId, setHistoryQuizId] = useState("");
  const [selectedAttempt, setSelectedAttempt] = useState("");
  const [historyBreakdown, setHistoryBreakdown] = useState<EvaluatedQuizResponse["responses_evaluated"] | null>(null);
  const docsForSubject = (docsQuery.data ?? []).filter((doc) => !subjectId || doc.subject_id === subjectId);
  const documentDetail = useQuery({ queryKey: ["api", "document", documentId], queryFn: () => getDocumentDetail(documentId), enabled: Boolean(documentId) });
  const quizSets = useQuery({ queryKey: ["api", "quiz-sets", subjectId], queryFn: () => listQuizSets(subjectId || undefined) });
  const attempts = useQuery({ queryKey: ["api", "quiz-attempts", historyQuizId], queryFn: () => listQuizAttempts(historyQuizId), enabled: Boolean(historyQuizId) });

  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!subjectId) return;
    setBusy(true); setError(null); setResult(null); setHistoryBreakdown(null);
    try {
      const data = await generateQuiz({ subject_id: subjectId, document_id: documentId || null, topic_id: topicId || null, difficulty, quiz_type: quizType, question_count: count });
      setGenerated(data); setHistoryQuizId(data.quiz_set.id); setAttempt(null); setAnswers({});
      await queryClient.invalidateQueries({ queryKey: ["api", "quiz-sets"] });
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const start = async (quizId: string) => {
    setBusy(true); setError(null); setResult(null); setHistoryBreakdown(null);
    try {
      const data = await startQuizAttempt(quizId);
      setGenerated({ quiz_set: data.quiz_set, questions: data.questions, resolved_difficulty: data.quiz_set.difficulty === "adaptive" ? "medium" : data.quiz_set.difficulty, ai_provider: "", ai_model: "" });
      setAttempt({ attempt: data.attempt, questions: data.questions }); setHistoryQuizId(quizId); setAnswers({}); setQuestionIndex(0); setStartedAt(Date.now());
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!attempt) return;
    setBusy(true); setError(null);
    try {
      const responses = attempt.questions.map((question) => ({ question_id: question.id, user_answer: answers[question.id] ?? "" }));
      const data = await submitQuizAttempt(attempt.attempt.id, responses, startedAt ? Math.floor((Date.now() - startedAt) / 1000) : undefined);
      setResult(data); setAttempt(null); await queryClient.invalidateQueries({ queryKey: ["api", "quiz-sets"] });
      await queryClient.invalidateQueries({ queryKey: ["api", "analytics"] }); await queryClient.invalidateQueries({ queryKey: ["api", "weak-topics"] }); await queryClient.invalidateQueries({ queryKey: ["api", "revision"] });
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const loadReview = async () => {
    if (!selectedAttempt) return;
    setBusy(true); setError(null);
    try { const review = await getQuizAttempt(selectedAttempt); setHistoryBreakdown(review.breakdown); }
    catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const currentQuestion = attempt?.questions[questionIndex];

  return <div className="space-y-4">
    <PageHeading eyebrow="Assessment workspace" title="Adaptive quizzes" description="Generate questions from processed material, submit answers for evaluation, then review explanations and the mastery updates recorded for your account." />
    <QueryStatus loading={subjectsQuery.isLoading || docsQuery.isLoading} error={subjectsQuery.error || docsQuery.error} />
    <div className="grid gap-3 xl:grid-cols-[300px_minmax(0,1fr)]">
      <section className={`${panelClass} p-4`}><h3 className="font-heading text-xs font-bold text-foreground">Configure and generate</h3><form className="mt-3 space-y-2.5" onSubmit={generate}><label className="block text-[10px] text-foreground-muted">Subject<select className={inputClass} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setDocumentId(""); setTopicId(""); }} required><option value="">Choose subject</option>{(subjectsQuery.data ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label className="block text-[10px] text-foreground-muted">Document<select className={inputClass} value={documentId} onChange={(event) => { setDocumentId(event.target.value); setTopicId(""); }}><option value="">All processed subject documents</option>{docsForSubject.map((doc) => <option key={doc.id} value={doc.id}>{doc.title} · {doc.processing_status}</option>)}</select></label>{documentDetail.data?.topics.length ? <label className="block text-[10px] text-foreground-muted">Topic<select className={inputClass} value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">All topics</option>{documentDetail.data.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label> : null}<label className="block text-[10px] text-foreground-muted">Difficulty<select className={inputClass} value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}><option value="adaptive">Adaptive</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="block text-[10px] text-foreground-muted">Question type<select className={inputClass} value={quizType} onChange={(event) => setQuizType(event.target.value as typeof quizType)}><option value="mixed">Mixed</option><option value="mcq">Multiple choice</option><option value="short_answer">Short answer</option></select></label><label className="block text-[10px] text-foreground-muted">Question count<input className={inputClass} type="number" min={1} max={50} value={count} onChange={(event) => setCount(Number(event.target.value))} /></label><Button type="submit" className="w-full" size="sm" disabled={busy || !subjectId}>{busy ? "Generating…" : "Generate questions"}</Button></form></section>
      <section className={`${panelClass} min-h-[420px] p-4`}>
        {error ? <Notice>{error}</Notice> : null}
        {attempt && currentQuestion ? <div><div className="flex items-center justify-between gap-2"><Badge variant="secondary">Question {questionIndex + 1} of {attempt.questions.length}</Badge><span className="text-[10px] text-foreground-muted">{currentQuestion.question_type.replace("_", " ")} · {currentQuestion.difficulty}</span></div><h3 className="mt-4 text-sm font-semibold leading-relaxed text-foreground">{currentQuestion.prompt}</h3>{currentQuestion.question_type === "mcq" ? <div className="mt-4 space-y-2">{(currentQuestion.options ?? []).map((option) => <label key={option.id} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-xs ${answers[currentQuestion.id] === option.id ? "border-primary/40 bg-primary/5" : "border-border"}`}><input type="radio" name={currentQuestion.id} value={option.id} checked={answers[currentQuestion.id] === option.id} onChange={() => setAnswers((current) => ({ ...current, [currentQuestion.id]: option.id }))} /><span className="text-foreground">{option.text}</span></label>)}</div> : <textarea aria-label="Short answer" className={`${inputClass} mt-4 min-h-32 py-2`} value={answers[currentQuestion.id] ?? ""} onChange={(event) => setAnswers((current) => ({ ...current, [currentQuestion.id]: event.target.value }))} maxLength={4000} />}{currentQuestion.source_page_numbers?.length ? <p className="mt-3 text-[10px] text-foreground-muted">Source pages: {currentQuestion.source_page_numbers.join(", ")}</p> : null}<div className="mt-4 flex flex-wrap justify-between gap-2"><Button size="sm" variant="secondary" disabled={questionIndex === 0} onClick={() => setQuestionIndex((index) => index - 1)}>Previous</Button>{questionIndex < attempt.questions.length - 1 ? <Button size="sm" onClick={() => setQuestionIndex((index) => index + 1)}>Next question</Button> : <Button size="sm" disabled={busy} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit answers"}</Button>}</div></div> : result ? <div><Badge variant="success">Graded</Badge><h3 className="mt-2 font-heading text-sm font-bold text-foreground">Score {result.attempt.score_percentage ?? 0}%</h3><p className="mt-1 text-xs text-foreground-secondary">{result.attempt.correct_count ?? 0} of {result.attempt.total_questions} points · mastery updates: {result.updated_topic_mastery.length} · revisions scheduled: {result.scheduled_revisions.length}</p><div className="mt-4 space-y-3">{result.responses_evaluated.map((item, index) => <ReviewAnswer key={item.question_id} item={item} index={index} />)}</div></div> : generated ? <div><div className="flex flex-wrap items-center justify-between gap-2"><div><Badge variant="secondary">{generated.questions.length} questions · {generated.resolved_difficulty}</Badge><h3 className="mt-2 font-heading text-sm font-bold text-foreground">{generated.quiz_set.title}</h3></div><Button size="sm" onClick={() => void start(generated.quiz_set.id)} disabled={busy}>Start quiz</Button></div><p className="mt-2 text-[11px] text-foreground-secondary">Answer keys remain on the server until you submit the attempt.</p></div> : <div><h3 className="font-heading text-sm font-bold text-foreground">Saved quizzes</h3><div className="mt-3 space-y-2">{(quizSets.data ?? []).map((quiz) => <article key={quiz.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"><div><p className="text-xs font-semibold text-foreground">{quiz.title}</p><p className="mt-1 text-[10px] text-foreground-muted">{quiz.question_count} questions · {quiz.difficulty} · {quiz.quiz_type}</p></div><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => { setGenerated(null); setResult(null); setHistoryQuizId(quiz.id); void start(quiz.id); }}>Start</Button><Button size="sm" variant="ghost" onClick={() => { setHistoryQuizId(quiz.id); setSelectedAttempt(""); }}>History</Button></div></article>)}{!quizSets.data?.length ? <p className="py-10 text-center text-xs text-foreground-muted">No generated quizzes yet. Choose a subject with processed source material to begin.</p> : null}</div></div>}
        {generated && !attempt && !result ? <div className="mt-4 space-y-2"><h4 className="text-[11px] font-semibold text-foreground">Question preview</h4>{generated.questions.map((question, index) => <p key={question.id} className="rounded border border-border px-2.5 py-2 text-[10px] text-foreground-secondary">{index + 1}. {question.prompt}</p>)}</div> : null}
        {historyQuizId && !attempt && !result ? <div className="mt-5 border-t border-border pt-3"><h4 className="text-[11px] font-semibold text-foreground">Attempt history</h4><div className="mt-2 flex gap-2"><select aria-label="Select an attempt" className={inputClass} value={selectedAttempt} onChange={(event) => setSelectedAttempt(event.target.value)}><option value="">Choose attempt</option>{(attempts.data ?? []).map((item) => <option key={item.id} value={item.id}>{new Date(item.started_at).toLocaleString()} · {item.status}{item.score_percentage != null ? ` · ${Math.round(item.score_percentage)}%` : ""}</option>)}</select><Button size="sm" variant="secondary" disabled={!selectedAttempt || busy} onClick={() => void loadReview()}>Review</Button></div>{historyBreakdown ? <div className="mt-3 space-y-2">{historyBreakdown.map((item, index) => <ReviewAnswer key={item.question_id} item={item} index={index} />)}</div> : null}</div> : null}
      </section>
    </div>
  </div>;
}

function ReviewAnswer({ item, index }: { item: EvaluatedQuizResponse["responses_evaluated"][number]; index: number }) {
  return <article className="rounded-lg border border-border p-3"><div className="flex items-start gap-2"><Badge variant={item.is_correct ? "success" : "warning"}>Q{index + 1} · {item.is_correct ? "Correct" : "Review"}</Badge><span className="text-xs text-foreground-secondary">{item.score_awarded} point{item.score_awarded === 1 ? "" : "s"}</span></div><p className="mt-2 text-[11px] text-foreground">Your answer: {item.user_answer || "No answer"}</p>{item.correct_answer ? <p className="mt-1 text-[11px] text-foreground-secondary">Correct answer: {item.correct_answer}</p> : null}{item.ai_feedback ? <p className="mt-1 text-[11px] text-foreground-secondary">{item.ai_feedback}</p> : null}{item.explanation ? <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground-muted">{item.explanation}</p> : null}</article>;
}

export function ConnectedAnalytics() {
  const [window, setWindow] = useState<"7d" | "30d" | "90d">("30d");
  const overview = useQuery({ queryKey: ["api", "analytics", "overview"], queryFn: () => getAnalyticsOverview() });
  const trends = useQuery({ queryKey: ["api", "analytics", "trends", window], queryFn: () => getAnalyticsTrends(window) });
  const topics = useQuery({ queryKey: ["api", "analytics", "topics"], queryFn: () => getMasteryTopics() });
  const history = useQuery({ queryKey: ["api", "quiz-history"], queryFn: async () => {
    const sets = await listQuizSets();
    const groups = await Promise.all(sets.map(async (set) => (await listQuizAttempts(set.id)).map((attempt) => ({ ...attempt, quiz_title: set.title }))));
    return groups.flat().sort((a, b) => b.started_at.localeCompare(a.started_at));
  } });
  const data = overview.data;
  return <div className="space-y-4"><PageHeading eyebrow="Measured learning" title="Learning analytics" description="Charts and totals use recorded sessions and graded attempts. Empty periods stay empty instead of showing estimates." /><QueryStatus loading={overview.isLoading || trends.isLoading || topics.isLoading || history.isLoading} error={overview.error || trends.error || topics.error || history.error} /><div className="flex gap-1 rounded-lg border border-border p-1">{(["7d", "30d", "90d"] as const).map((value) => <button key={value} type="button" aria-pressed={window === value} onClick={() => setWindow(value)} className={`rounded-md px-3 py-1.5 text-[11px] ${window === value ? "bg-primary/15 text-primary-soft" : "text-foreground-secondary"}`}>{value}</button>)}</div><div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"><Metric label="Average accuracy" value={data?.has_activity ? `${Math.round(data.average_accuracy_percent)}%` : "—"} detail="Graded quiz responses" /><Metric label="Mastery" value={data?.has_activity ? `${Math.round(data.overall_mastery_score)}%` : "—"} detail="Assessed topics" /><Metric label="Quizzes" value={data?.quizzes_completed ?? "—"} detail="Completed attempts" /><Metric label="Study time" value={data?.has_activity ? `${data.total_study_minutes} min` : "—"} detail="Recorded sessions" /></div><div className="grid gap-3 xl:grid-cols-2"><section className={panelClass}><div className="panel-head px-4"><h3 className="font-heading text-xs font-bold text-foreground">Accuracy trend</h3><span className="meta">Last {window}</span></div><div className="p-3"><AnalyticsChart points={trends.data?.points ?? []} /></div></section><section className={panelClass}><div className="panel-head px-4"><h3 className="font-heading text-xs font-bold text-foreground">Study activity</h3><span className="meta">Last {window}</span></div>{trends.data?.points.length ? <div className="h-64 p-3"><ResponsiveContainer width="100%" height="100%"><BarChart data={trends.data.points} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}><CartesianGrid stroke="var(--border-subtle)" strokeDasharray="4 6" vertical={false} /><XAxis dataKey="date" stroke="var(--text-muted)" fontSize={10} tickLine={false} axisLine={false} /><YAxis stroke="var(--text-muted)" fontSize={10} tickLine={false} axisLine={false} /><Tooltip contentStyle={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)", borderRadius: 12, fontSize: 11, color: "var(--text-primary)" }} /><Bar dataKey="study_minutes" name="Study minutes" fill="var(--accent-teal)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <p className="flex min-h-[260px] items-center justify-center px-5 text-center text-xs text-foreground-muted">No study sessions were recorded in this period.</p>}</section></div><div className="grid gap-3 xl:grid-cols-2"><section className={panelClass}><div className="panel-head px-4"><h3 className="font-heading text-xs font-bold text-foreground">Topic performance</h3></div><div className="divide-y divide-border/70">{(topics.data ?? []).slice(0, 12).map((topic) => <div key={topic.topic_id} className="flex items-center justify-between gap-3 px-4 py-2.5"><div className="min-w-0"><p className="truncate text-[11px] font-semibold text-foreground">{topic.topic_name}</p><p className="text-[10px] text-foreground-muted">{topic.subject_name} · {topic.attempts_count} attempts</p></div><div className="text-right"><p className="text-[11px] font-semibold text-foreground">{Math.round(topic.mastery_score)}% mastery</p><p className="text-[9px] text-foreground-muted">{Math.round(topic.accuracy_rate)}% accuracy</p></div></div>)}{!topics.data?.length ? <p className="p-6 text-center text-xs text-foreground-muted">Topic performance appears after assessments.</p> : null}</div></section><section className={panelClass}><div className="panel-head px-4"><h3 className="font-heading text-xs font-bold text-foreground">Quiz history</h3></div><div className="divide-y divide-border/70">{(history.data ?? []).slice(0, 12).map((attempt) => <div key={attempt.id} className="flex items-center justify-between gap-3 px-4 py-2.5"><div className="min-w-0"><p className="truncate text-[11px] font-semibold text-foreground">{attempt.quiz_title}</p><p className="text-[10px] text-foreground-muted">{new Date(attempt.started_at).toLocaleString()}</p></div><Badge variant={attempt.status === "evaluated" ? "success" : "secondary"}>{attempt.status === "evaluated" ? `${Math.round(attempt.score_percentage ?? 0)}%` : "In progress"}</Badge></div>)}{!history.data?.length ? <p className="p-6 text-center text-xs text-foreground-muted">No quiz attempts recorded yet.</p> : null}</div></section></div></div>;
}

export function ConnectedWeaknesses() {
  const queryClient = useQueryClient();
  const [severity, setSeverity] = useState<"all" | "critical" | "moderate">("all");
  const topics = useQuery({ queryKey: ["api", "weak-topics", severity], queryFn: () => getWeakTopics(severity) });
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState("");
  const schedule = async (topic: TopicMasteryDetail) => {
    setBusyId(topic.topic_id); setError(null);
    try { await createRevision({ subject_id: topic.subject_id, topic_id: topic.topic_id, title: `Review ${topic.topic_name}`, scheduled_for: new Date(Date.now() + 86400000).toISOString().slice(0, 10), priority: topic.weakness_level === "critical" ? 1 : 2 }); await queryClient.invalidateQueries({ queryKey: ["api", "revision"] }); }
    catch (cause) { setError(asMessage(cause)); }
    finally { setBusyId(""); }
  };
  return <div className="space-y-4"><PageHeading eyebrow="Evidence from assessments" title="Weakness detection" description="Topics appear here only after real quiz attempts produce mastery and accuracy evidence. Each recommendation links to practice or schedules a review." />{error ? <Notice>{error}</Notice> : null}<div className="flex gap-1">{(["all", "critical", "moderate"] as const).map((value) => <button key={value} type="button" aria-pressed={severity === value} onClick={() => setSeverity(value)} className={`rounded-lg border px-3 py-2 text-[11px] capitalize ${severity === value ? "border-primary/40 bg-primary/10 text-primary-soft" : "border-border text-foreground-secondary"}`}>{value}</button>)}</div><QueryStatus loading={topics.isLoading} error={topics.error} />{topics.data?.length ? <div className="grid gap-2.5 md:grid-cols-2">{topics.data.map((topic) => <article key={topic.topic_id} className={`${panelClass} p-4`}><div className="flex items-start justify-between gap-2"><div><h3 className="font-heading text-sm font-bold text-foreground">{topic.topic_name}</h3><p className="mt-1 text-[10px] text-foreground-muted">{topic.subject_name} · {topic.attempts_count} attempts</p></div><Badge variant={topic.weakness_level === "critical" ? "danger" : "warning"}>{topic.weakness_level}</Badge></div><div className="mt-3 grid grid-cols-2 gap-2 text-[11px]"><p className="rounded bg-canvas/50 p-2 text-foreground-secondary">Mastery <strong className="text-foreground">{Math.round(topic.mastery_score)}%</strong></p><p className="rounded bg-canvas/50 p-2 text-foreground-secondary">Accuracy <strong className="text-foreground">{Math.round(topic.accuracy_rate)}%</strong></p></div>{topic.misconception_tags.length ? <p className="mt-2 text-[10px] text-foreground-secondary">Evidence: {topic.misconception_tags.join(", ")}</p> : null}<p className="mt-2 text-[10px] text-foreground-muted">{topic.recommended_action}</p><div className="mt-3 flex flex-wrap gap-2"><Link className="rounded-md border border-border px-2.5 py-1.5 text-[10px] text-primary-soft" to={`/quizzes?subject=${encodeURIComponent(topic.subject_id)}`}>Practice</Link><Link className="rounded-md border border-border px-2.5 py-1.5 text-[10px] text-primary-soft" to={`/tutor?subject=${encodeURIComponent(topic.subject_id)}`}>Tutor</Link><Button size="sm" variant="secondary" disabled={busyId === topic.topic_id} onClick={() => void schedule(topic)}>{busyId === topic.topic_id ? "Scheduling…" : "Schedule review"}</Button></div></article>)}</div> : topics.isSuccess ? <section className={`${panelClass} p-8 text-center`}><h3 className="font-heading text-sm font-bold text-foreground">No measured weaknesses</h3><p className="mt-1 text-xs text-foreground-secondary">Complete a quiz to build evidence for topic mastery and recommendations.</p><Link className="mt-3 inline-block text-xs text-primary-soft" to="/quizzes">Open quizzes</Link></section> : null}<button className="sr-only" onClick={() => queryClient.invalidateQueries({ queryKey: ["api", "weak-topics"] })}>Refresh weakness data</button></div>;
}

export function ConnectedRevision() {
  const queryClient = useQueryClient();
  const subjects = useQuery({ queryKey: ["api", "subjects"], queryFn: () => listSubjects() });
  const tasksQuery = useQuery({ queryKey: ["api", "revision"], queryFn: () => getRevisionBuckets() });
  const [title, setTitle] = useState("");
  const [scheduledFor, setScheduledFor] = useState(new Date().toISOString().slice(0, 10));
  const [subjectId, setSubjectId] = useState("");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [bucket, setBucket] = useState<keyof RevisionBuckets>("due_today");
  const [month, setMonth] = useState(new Date());
  const [rescheduleDates, setRescheduleDates] = useState<Record<string, string>>({});
  const [quality, setQuality] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buckets = tasksQuery.data;
  const allTasks = useMemo(
    () => buckets ? [...buckets.overdue, ...buckets.due_today, ...buckets.upcoming, ...buckets.completed] : [],
    [buckets],
  );
  const visibleTasks = buckets?.[bucket] ?? [];
  const refresh = async () => queryClient.invalidateQueries({ queryKey: ["api", "revision"] });
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(null);
    try { await createRevision({ title: title.trim(), subject_id: subjectId || null, scheduled_for: scheduledFor }); setTitle(""); await refresh(); }
    catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const mutateTask = async (task: RevisionTask, action: "complete" | "skip" | "delete" | "reschedule") => {
    setBusy(true); setError(null);
    try {
      if (action === "complete") await completeRevision(task.id, quality[task.id] ?? 4);
      else if (action === "skip") await skipRevision(task.id);
      else if (action === "delete") await deleteRevision(task.id);
      else await rescheduleRevision(task.id, rescheduleDates[task.id] ?? task.scheduled_for);
      await refresh();
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const tasksByDate = useMemo(() => allTasks.reduce<Record<string, RevisionTask[]>>((map, task) => { map[task.scheduled_for] = [...(map[task.scheduled_for] ?? []), task]; return map; }, {}), [allTasks]);
  return <div className="space-y-4"><PageHeading eyebrow="Recall and revision" title="Revision planner" description="Create manual review tasks, track recall quality, and use the server-side spaced-repetition schedule created from completed reviews." />{error ? <Notice>{error}</Notice> : null}<div className="grid gap-3 xl:grid-cols-[300px_minmax(0,1fr)]"><section className={`${panelClass} p-4`}><h3 className="font-heading text-xs font-bold text-foreground">Schedule a review</h3><form className="mt-3 space-y-2.5" onSubmit={create}><label className="block text-[10px] text-foreground-muted">Task title<input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} /></label><label className="block text-[10px] text-foreground-muted">Subject<select className={inputClass} value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">General review</option>{(subjects.data ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label className="block text-[10px] text-foreground-muted">Review date<input className={inputClass} type="date" value={scheduledFor} onChange={(event) => setScheduledFor(event.target.value)} required /></label><Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Create task"}</Button></form><div className="mt-4 grid grid-cols-2 gap-2"><Metric label="Overdue" value={buckets?.overdue.length ?? "—"} detail="Needs attention" /><Metric label="Due today" value={buckets?.due_today.length ?? "—"} detail="Scheduled today" /><Metric label="Upcoming" value={buckets?.upcoming.length ?? "—"} detail="Future tasks" /><Metric label="Completed" value={buckets?.completed.length ?? "—"} detail="Past reviews" /></div></section><section className={`${panelClass} min-h-[460px]`}><div className="panel-head flex-wrap gap-2 px-4"><h3 className="font-heading text-xs font-bold text-foreground">Your schedule</h3><div className="flex gap-1"><button type="button" aria-pressed={view === "list"} className={`rounded px-2 py-1 text-[10px] ${view === "list" ? "bg-primary/15 text-primary-soft" : "text-foreground-muted"}`} onClick={() => setView("list")}>List</button><button type="button" aria-pressed={view === "calendar"} className={`rounded px-2 py-1 text-[10px] ${view === "calendar" ? "bg-primary/15 text-primary-soft" : "text-foreground-muted"}`} onClick={() => setView("calendar")}>Calendar</button></div></div><QueryStatus loading={tasksQuery.isLoading} error={tasksQuery.error} />{view === "list" ? <><div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">{(["overdue", "due_today", "upcoming", "completed"] as const).map((key) => <button key={key} type="button" aria-pressed={bucket === key} onClick={() => setBucket(key)} className={`rounded-md px-2 py-1.5 text-[10px] capitalize ${bucket === key ? "bg-primary/10 text-primary-soft" : "text-foreground-secondary"}`}>{key.replace("_", " ")} ({buckets?.[key].length ?? 0})</button>)}</div><div className="divide-y divide-border/70">{visibleTasks.map((task) => <article key={task.id} className="space-y-2 px-4 py-3"><div className="flex items-start justify-between gap-2"><div><h4 className="text-xs font-semibold text-foreground">{task.title}</h4><p className="mt-1 text-[10px] text-foreground-muted">{task.subject_name ?? "General review"} · {task.scheduled_for} · {task.interval_days} day interval</p></div><Badge variant={task.status === "completed" ? "success" : task.is_overdue ? "danger" : "secondary"}>{task.status === "completed" ? "Completed" : task.is_overdue ? "Overdue" : task.status}</Badge></div>{task.status !== "completed" ? <div className="flex flex-wrap items-end gap-2"><label className="text-[9px] text-foreground-muted">Recall quality<select aria-label={`Recall quality for ${task.title}`} className={`${inputClass} w-28`} value={quality[task.id] ?? 4} onChange={(event) => setQuality((values) => ({ ...values, [task.id]: Number(event.target.value) }))}>{[0,1,2,3,4,5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select></label><Button size="sm" disabled={busy} onClick={() => void mutateTask(task, "complete")}>Complete</Button><label className="text-[9px] text-foreground-muted">New date<input aria-label={`New date for ${task.title}`} className={`${inputClass} w-36`} type="date" value={rescheduleDates[task.id] ?? task.scheduled_for} onChange={(event) => setRescheduleDates((values) => ({ ...values, [task.id]: event.target.value }))} /></label><Button size="sm" variant="secondary" disabled={busy} onClick={() => void mutateTask(task, "reschedule")}>Reschedule</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void mutateTask(task, "skip")}>Skip</Button></div> : null}<div className="flex justify-end"><Button size="sm" variant="ghost" disabled={busy} onClick={() => void mutateTask(task, "delete")}>Delete</Button></div></article>)}{!visibleTasks.length ? <p className="p-8 text-center text-xs text-foreground-muted">No tasks in this section.</p> : null}</div></> : <div className="p-3"><div className="mb-3 flex items-center justify-between"><Button size="sm" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>Previous</Button><p className="text-xs font-semibold text-foreground">{month.toLocaleString(undefined, { month: "long", year: "numeric" })}</p><Button size="sm" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Next</Button></div><div className="grid grid-cols-7 gap-1">{["S","M","T","W","T","F","S"].map((day, index) => <p key={`${day}-${index}`} className="p-1 text-center text-[9px] text-foreground-muted">{day}</p>)}{Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: daysInMonth }, (_, index) => { const day = index + 1; const key = `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`; return <button key={key} type="button" onClick={() => { setScheduledFor(key); setView("list"); setBucket("upcoming"); }} className="min-h-16 rounded-md border border-border p-1 text-left hover:border-primary/40"><span className="text-[10px] text-foreground">{day}</span>{(tasksByDate[key] ?? []).slice(0,2).map((task) => <span key={task.id} className="mt-1 block truncate rounded bg-primary/10 px-1 text-[8px] text-primary-soft">{task.title}</span>)}</button>; })}</div></div>}</section></div></div>;
}

export function ConnectedSettings() {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["api", "auth", "me"], queryFn: getMe });
  const [name, setName] = useState("");
  const [category, setCategory] = useState<LearnerCategory>("college");
  const [timezone, setTimezone] = useState("UTC");
  const [depth, setDepth] = useState<LearningPreferences["default_explanation_depth"]>("intermediate");
  const [difficulty, setDifficulty] = useState<LearningPreferences["preferred_quiz_difficulty"]>("adaptive");
  const [goal, setGoal] = useState(45);
  const [strictness, setStrictness] = useState<LearningPreferences["tutor_hint_strictness"]>("socratic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!me.data) return;
    setName(me.data.profile.full_name ?? ""); setCategory(me.data.profile.learner_category); setTimezone(me.data.profile.timezone);
    setDepth(me.data.preferences.default_explanation_depth); setDifficulty(me.data.preferences.preferred_quiz_difficulty); setGoal(me.data.preferences.daily_study_goal_minutes); setStrictness(me.data.preferences.tutor_hint_strictness);
  }, [me.data]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      await updateProfile({ full_name: name.trim() || null, learner_category: category, timezone });
      await updatePreferences({ default_explanation_depth: depth, preferred_quiz_difficulty: difficulty, daily_study_goal_minutes: goal, tutor_hint_strictness: strictness });
      await queryClient.invalidateQueries({ queryKey: ["api", "auth", "me"] });
    } catch (cause) { setError(asMessage(cause)); }
    finally { setBusy(false); }
  };
  return <div className="space-y-4"><PageHeading eyebrow="Account and personalization" title="Profile & Settings" description="These settings are read from and saved to your authenticated profile. API credentials remain on the backend." /><QueryStatus loading={me.isLoading} error={me.error} />{error ? <Notice>{error}</Notice> : null}<form onSubmit={save} className="grid gap-3 xl:grid-cols-2"><section className={`${panelClass} p-4`}><h3 className="font-heading text-xs font-bold text-foreground">Profile</h3><div className="mt-3 space-y-2.5"><label className="block text-[10px] text-foreground-muted">Email<input className={inputClass} value={me.data?.profile.email ?? ""} readOnly /></label><label className="block text-[10px] text-foreground-muted">Full name<input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} /></label><label className="block text-[10px] text-foreground-muted">Learner category<select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value as typeof category)}><option value="school">School</option><option value="college">College</option><option value="competitive_exam">Competitive exam</option><option value="independent">Independent</option><option value="professional">Professional</option></select></label><label className="block text-[10px] text-foreground-muted">Timezone<input className={inputClass} value={timezone} onChange={(event) => setTimezone(event.target.value)} maxLength={64} /></label></div></section><section className={`${panelClass} p-4`}><h3 className="font-heading text-xs font-bold text-foreground">Learning preferences</h3><div className="mt-3 space-y-2.5"><label className="block text-[10px] text-foreground-muted">Explanation depth<select className={inputClass} value={depth} onChange={(event) => setDepth(event.target.value as typeof depth)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="exam_focused">Exam focused</option></select></label><label className="block text-[10px] text-foreground-muted">Default quiz difficulty<select className={inputClass} value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}><option value="adaptive">Adaptive</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="block text-[10px] text-foreground-muted">Daily study goal (minutes)<input className={inputClass} type="number" min={5} max={720} value={goal} onChange={(event) => setGoal(Number(event.target.value))} /></label><label className="block text-[10px] text-foreground-muted">Tutor guidance style<select className={inputClass} value={strictness} onChange={(event) => setStrictness(event.target.value as typeof strictness)}><option value="socratic">Socratic</option><option value="guided">Guided</option><option value="concise">Concise</option></select></label></div></section><div className="xl:col-span-2"><Button type="submit" disabled={busy || me.isLoading}>{busy ? "Saving…" : "Save account settings"}</Button></div></form></div>;
}
