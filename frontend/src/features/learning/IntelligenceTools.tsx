import { useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Check,
  CircleDashed,
  FileText,
  GitCompare,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateFlashcard,
  useDeleteFlashcard,
  useFlashcards,
  useUpdateFlashcard,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { LocalDocument } from "@/services/localWorkspace";
import type { ExplanationDepth } from "@/types/domain";
import { formatFileSize } from "@/utils/formatters";
import type { IntelligenceToolId } from "@/features/learning/intelligence";

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-border bg-canvas/70 px-2 text-[11.5px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50";

const DEPTH_LABEL: Record<ExplanationDepth, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  exam_focused: "Exam focused",
};

export interface ToolPanelProps {
  tool: IntelligenceToolId;
  document: LocalDocument | null;
  documents: LocalDocument[];
  depth: ExplanationDepth;
  onSelectTool: (tool: IntelligenceToolId) => void;
  noteDraft: string;
  onNoteDraftChange: (value: string) => void;
  noteChanged: boolean;
  onSaveNote: () => void;
  noteSaving: boolean;
}

function BackendNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-[11px] leading-relaxed text-warning">
      <CircleDashed aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function OutputEmpty({
  icon,
  title,
  description,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-canvas/30 px-5 py-8 text-center">
      <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-elevated text-teal">
        {icon ?? <Sparkles aria-hidden="true" className="h-4 w-4" />}
      </span>
      <p className="font-heading text-[12.5px] font-bold text-foreground">{title}</p>
      <p className="mt-1 max-w-md text-[11px] leading-relaxed text-foreground-secondary">
        {description}
      </p>
    </div>
  );
}

function RequiresDocument() {
  return (
    <OutputEmpty
      icon={<FileText aria-hidden="true" className="h-4 w-4" />}
      title="Select a source document"
      description="Choose a document saved on this device from the source panel. Only file details are stored; file contents are not read yet."
    />
  );
}

function DisabledGenerate({
  label,
  reason,
  icon,
}: {
  label: string;
  reason: string;
  icon?: ReactNode;
}) {
  return (
    <Button type="button" variant="secondary" size="sm" disabled title={reason}>
      {icon ?? <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />}
      {label}
    </Button>
  );
}

/* ------------------------------- Summary -------------------------------- */

const SUMMARY_SCOPE_LABEL: Record<string, string> = {
  full: "full-document",
  chapter: "chapter-wise",
  topic: "topic-wise",
};

function SummaryTool() {
  const [format, setFormat] = useState<"short" | "medium" | "detailed">("medium");
  const [scope, setScope] = useState("full");
  const [takeaways, setTakeaways] = useState(true);

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="eyebrow mb-1.5">Summary format</p>
          <Tabs value={format} onValueChange={(value) => setFormat(value as typeof format)}>
            <TabsList aria-label="Summary format">
              <TabsTrigger value="short">Short</TabsTrigger>
              <TabsTrigger value="medium">Medium</TabsTrigger>
              <TabsTrigger value="detailed">Detailed</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="summary-scope">
            Summary scope
          </label>
          <select
            id="summary-scope"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="full">Full document</option>
            <option value="chapter">Chapter-wise</option>
            <option value="topic">Topic-wise</option>
          </select>
        </div>
      </div>

      <label className="flex w-fit items-center gap-2 text-[11.5px] text-foreground-secondary">
        <input
          type="checkbox"
          checked={takeaways}
          onChange={(event) => setTakeaways(event.target.checked)}
          className="h-3.5 w-3.5 accent-[#2dd4bf]"
        />
        Include important takeaways
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[10.5px] text-foreground-muted">
          Planned output: {format} {SUMMARY_SCOPE_LABEL[scope]} summary
          {takeaways ? " with takeaways" : " without takeaways"}.
        </p>
        <DisabledGenerate
          label="Generate summary"
          reason="Summary generation needs document processing and the AI provider."
        />
      </div>

      {scope !== "full" ? (
        <p className="text-[10.5px] text-foreground-muted">
          Chapters and topics are identified during processing, so this scope becomes available after
          the document has been parsed.
        </p>
      ) : null}

      <BackendNote>
        Needs text extraction, chapter detection and the AI provider. Nothing is summarised from the
        file name alone.
      </BackendNote>

      <OutputEmpty
        title="No summary generated"
        description="A grounded summary with page references appears here after the document pipeline and AI provider are connected."
      />
    </div>
  );
}

/* ------------------------------- Keywords ------------------------------- */

function KeywordsTool() {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("frequency");

  return (
    <div className="space-y-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Label htmlFor="keyword-search" className="eyebrow mb-1.5 block">
            Search concepts
          </Label>
          <Input
            id="keyword-search"
            placeholder="Filter extracted keywords…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 text-[11.5px]"
          />
        </div>
        <div className="w-full sm:w-44">
          <label className="eyebrow mb-1.5 block" htmlFor="keyword-order">
            Order
          </label>
          <select
            id="keyword-order"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="frequency">By frequency</option>
            <option value="alpha">Alphabetical</option>
          </select>
        </div>
      </div>

      <BackendNote>
        Keyword, recurring-term and central-concept extraction needs the extracted document text.
        {query.trim() ? ` Search "${query.trim()}" applies once keywords exist.` : ""}
      </BackendNote>

      <OutputEmpty
        title="No keywords extracted yet"
        description="Extracted concepts will show their frequency and source pages here. They are not guessed from the file name."
      />
    </div>
  );
}

/* ------------------------------- Glossary ------------------------------- */

function GlossaryTool() {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<"simple" | "detailed">("simple");

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <Label htmlFor="glossary-search" className="eyebrow mb-1.5 block">
            Search terms
          </Label>
          <Input
            id="glossary-search"
            placeholder="Find a technical term…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 text-[11.5px]"
          />
        </div>
        <div>
          <p className="eyebrow mb-1.5">Definition style</p>
          <Tabs value={level} onValueChange={(value) => setLevel(value as typeof level)}>
            <TabsList aria-label="Glossary definition style">
              <TabsTrigger value="simple">Simple</TabsTrigger>
              <TabsTrigger value="detailed">Detailed</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      <BackendNote>
        Terms and definitions are extracted during document processing. The chosen style
        ({level === "simple" ? "simple definitions" : "detailed explanations"}) is sent with the
        request once the AI service exists.
      </BackendNote>

      <OutputEmpty
        title="Glossary is empty"
        description="Technical terms, short definitions, longer explanations and source-page links will appear here."
      />
    </div>
  );
}

/* ------------------------------- Formulas ------------------------------- */

function FormulasTool() {
  const [groupBy, setGroupBy] = useState("chapter");
  const [query, setQuery] = useState("");

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="formula-group">
            Organise formulas by
          </label>
          <select
            id="formula-group"
            value={groupBy}
            onChange={(event) => setGroupBy(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="chapter">Chapter</option>
            <option value="topic">Topic</option>
          </select>
        </div>
        <div>
          <Label htmlFor="formula-search" className="eyebrow mb-1.5 block">
            Search formulas
          </Label>
          <Input
            id="formula-search"
            placeholder="Filter by symbol or name…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 text-[11.5px]"
          />
        </div>
      </div>

      <BackendNote>
        Formula and equation detection needs layout-aware extraction. Symbols are explained beside
        each formula, grouped by {groupBy}, with the original source reference.
      </BackendNote>

      <OutputEmpty
        title="No formulas extracted yet"
        description="Equations appear here with their variables, symbols and source page. Nothing is transcribed from the file name."
      />
    </div>
  );
}

/* ------------------------------ Concept map ----------------------------- */

function ConceptMapTool() {
  const [focus, setFocus] = useState("hierarchy");

  return (
    <div className="space-y-3.5">
      <div className="sm:w-64">
        <label className="eyebrow mb-1.5 block" htmlFor="map-focus">
          Map focus
        </label>
        <select
          id="map-focus"
          value={focus}
          onChange={(event) => setFocus(event.target.value)}
          className={SELECT_CLASS}
        >
          <option value="hierarchy">Concept hierarchy</option>
          <option value="dependencies">Dependencies</option>
          <option value="related">Related topics</option>
        </select>
      </div>

      <BackendNote>
        A useful concept map needs real extracted concepts and their relationships. The app will not
        draw a decorative diagram without source evidence.
      </BackendNote>

      <OutputEmpty
        title="No concept map available"
        description={
          focus === "hierarchy"
            ? "Concepts will be arranged from central ideas down to supporting details."
            : focus === "dependencies"
              ? "Prerequisite links between concepts will be shown here."
              : "Concepts that share source context will be linked here."
        }
      />
    </div>
  );
}

/* -------------------------------- Tables -------------------------------- */

function TablesTool() {
  const [query, setQuery] = useState("");

  return (
    <div className="space-y-3.5">
      <div className="max-w-sm">
        <Label htmlFor="table-search" className="eyebrow mb-1.5 block">
          Search tables
        </Label>
        <Input
          id="table-search"
          placeholder="Filter by table title…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-8 text-[11.5px]"
        />
      </div>

      <BackendNote>
        Comparison tables are detected during extraction. Each table keeps its source page so the
        comparison can be checked.
      </BackendNote>

      <OutputEmpty
        title="No comparison tables found"
        description="Structured comparison tables from the document will be listed here for quick review."
      />
    </div>
  );
}

/* ------------------------------ Study guide ----------------------------- */

function StudyGuideTool({
  document,
  noteDraft,
  onNoteDraftChange,
  noteChanged,
  onSaveNote,
  noteSaving,
}: Pick<
  ToolPanelProps,
  "document" | "noteDraft" | "onNoteDraftChange" | "noteChanged" | "onSaveNote" | "noteSaving"
>) {
  if (!document) return <RequiresDocument />;

  return (
    <div className="space-y-3.5">
      <BackendNote>
        Automatic study-guide generation needs document processing and the AI service. Your own
        study guide is the editable note for this document, saved in this browser.
      </BackendNote>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label htmlFor="studio-guide" className="text-[12px] font-semibold">
            Study guide draft
          </Label>
          <p className="mt-0.5 text-[10.5px] text-foreground-muted">
            Use one line per point: definitions, explanations, key points, examples.
          </p>
        </div>
        <DisabledGenerate
          label="Generate study guide"
          reason="Automatic generation needs the Phase 5 AI service."
        />
      </div>

      <Textarea
        id="studio-guide"
        value={noteDraft}
        onChange={(event) => onNoteDraftChange(event.target.value)}
        placeholder={
          "Define the main idea in one sentence…\n\nExplain how it works…\n\nKey points:\n1.\n2.\n\nExample from the source:"
        }
        className="min-h-[200px] text-[12.5px] leading-relaxed"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10.5px] text-foreground-muted">
          {noteChanged
            ? "You have unsaved changes to this guide."
            : "This guide matches the saved note for this document."}
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={!noteChanged || noteSaving}
          onClick={onSaveNote}
        >
          Save guide
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------- Flashcards ----------------------------- */

function FlashcardsTool({ document }: { document: LocalDocument | null }) {
  const { toast } = useToast();
  const { data: cards } = useFlashcards(document?.id);
  const createCard = useCreateFlashcard();
  const updateCard = useUpdateFlashcard(document?.id);
  const deleteCard = useDeleteFlashcard(document?.id);

  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");

  if (!document) return <RequiresDocument />;

  const canAdd = front.trim().length > 0 && back.trim().length > 0;

  const addCard = () => {
    if (!canAdd) return;
    createCard.mutate(
      { document_id: document.id, front, back },
      {
        onSuccess: () => {
          setFront("");
          setBack("");
          toast({ variant: "success", title: "Flashcard saved on this device" });
        },
        onError: (error) =>
          toast({
            variant: "error",
            title: "Flashcard was not saved",
            description: error instanceof Error ? error.message : "Unknown local storage error.",
          }),
      },
    );
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Active recall</p>
          <p className="mt-0.5 text-[11px] text-foreground-secondary">
            {cards.length === 0
              ? "No cards for this document yet."
              : `${cards.length} card${cards.length === 1 ? "" : "s"} saved in this browser.`}
          </p>
        </div>
        <DisabledGenerate
          label="Generate from document"
          reason="Automatic card generation needs document processing and the AI service."
        />
      </div>

      <div className="rounded-xl border border-border bg-canvas/35 p-3">
        <p className="eyebrow mb-2.5">Add a card manually</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <Label htmlFor="flashcard-front" className="mb-1 block text-[11px]">
              Card question
            </Label>
            <Input
              id="flashcard-front"
              value={front}
              onChange={(event) => setFront(event.target.value)}
              placeholder="What does a TLB cache?"
              className="h-8 text-[11.5px]"
            />
          </div>
          <div>
            <Label htmlFor="flashcard-back" className="mb-1 block text-[11px]">
              Card answer
            </Label>
            <Input
              id="flashcard-back"
              value={back}
              onChange={(event) => setBack(event.target.value)}
              placeholder="Recent virtual-to-physical page translations"
              className="h-8 text-[11.5px]"
            />
          </div>
        </div>
        <div className="mt-2.5 flex justify-end">
          <Button type="button" size="sm" disabled={!canAdd} onClick={addCard}>
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            Add card
          </Button>
        </div>
      </div>

      {cards.length > 0 ? (
        <ul className="space-y-2">
          {cards.map((card) => {
            const isEditing = editingId === card.id;
            const isRevealed = Boolean(revealed[card.id]);
            return (
              <li key={card.id} className="rounded-xl border border-border bg-surface p-3">
                {isEditing ? (
                  <div className="space-y-2">
                    <div>
                      <Label htmlFor={`edit-front-${card.id}`} className="mb-1 block text-[11px]">
                        Edit question
                      </Label>
                      <Input
                        id={`edit-front-${card.id}`}
                        value={editFront}
                        onChange={(event) => setEditFront(event.target.value)}
                        className="h-8 text-[11.5px]"
                      />
                    </div>
                    <div>
                      <Label htmlFor={`edit-back-${card.id}`} className="mb-1 block text-[11px]">
                        Edit answer
                      </Label>
                      <Input
                        id={`edit-back-${card.id}`}
                        value={editBack}
                        onChange={(event) => setEditBack(event.target.value)}
                        className="h-8 text-[11.5px]"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        <X aria-hidden="true" className="h-3 w-3" />
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!editFront.trim() || !editBack.trim()}
                        onClick={() =>
                          updateCard.mutate(
                            { id: card.id, front: editFront, back: editBack },
                            {
                              onSuccess: () => setEditingId(null),
                              onError: (error) =>
                                toast({
                                  variant: "error",
                                  title: "Card was not updated",
                                  description:
                                    error instanceof Error
                                      ? error.message
                                      : "Unknown local storage error.",
                                }),
                            },
                          )
                        }
                      >
                        <Check aria-hidden="true" className="h-3 w-3" />
                        Save card
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12px] font-semibold leading-snug text-foreground">
                        {card.front}
                      </p>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          aria-label={`Edit card ${card.front}`}
                          onClick={() => {
                            setEditingId(card.id);
                            setEditFront(card.front);
                            setEditBack(card.back);
                          }}
                        >
                          <Pencil aria-hidden="true" className="h-3 w-3 text-foreground-secondary" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          aria-label={`Delete card ${card.front}`}
                          onClick={() => deleteCard.mutate(card.id)}
                        >
                          <Trash2 aria-hidden="true" className="h-3 w-3 text-foreground-secondary" />
                        </Button>
                      </div>
                    </div>
                    {isRevealed ? (
                      <p className="mt-2 border-t border-border pt-2 text-[11.5px] leading-relaxed text-foreground-secondary">
                        {card.back}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-1.5 h-6 px-1.5 text-[10.5px]"
                      aria-label={`${isRevealed ? "Hide" : "Show"} answer for ${card.front}`}
                      onClick={() =>
                        setRevealed((current) => ({ ...current, [card.id]: !isRevealed }))
                      }
                    >
                      {isRevealed ? "Hide answer" : "Show answer"}
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Manual cards are stored in this browser, tied to this document, and removed when the document
        is removed. Automatic generation needs document processing and an AI provider.
      </p>
    </div>
  );
}

/* --------------------------- Practice questions ------------------------- */

function PracticeTool() {
  const [format, setFormat] = useState("mixed");
  const [difficulty, setDifficulty] = useState("medium");
  const [count, setCount] = useState(5);

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="practice-format">
            Question format
          </label>
          <select
            id="practice-format"
            value={format}
            onChange={(event) => setFormat(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="mixed">Mixed</option>
            <option value="mcq">Multiple choice</option>
            <option value="short">Short answer</option>
            <option value="conceptual">Conceptual</option>
          </select>
        </div>
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="practice-difficulty">
            Difficulty
          </label>
          <select
            id="practice-difficulty"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
            <option value="adaptive">Adaptive</option>
          </select>
        </div>
        <div>
          <Label htmlFor="practice-count" className="eyebrow mb-1.5 block">
            Questions (1–20)
          </Label>
          <Input
            id="practice-count"
            type="number"
            min={1}
            max={20}
            value={count}
            onChange={(event) => {
              const next = Number(event.target.value);
              setCount(Number.isFinite(next) ? Math.min(20, Math.max(1, Math.round(next))) : 1);
            }}
            className="h-8 text-[11.5px]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[10.5px] text-foreground-muted">
          Planned set: {count} {format === "mixed" ? "mixed-format" : format} question
          {count === 1 ? "" : "s"} at {difficulty} level, each with a source page.
        </p>
        <DisabledGenerate
          label="Generate practice questions"
          reason="Practice generation needs topic extraction, the quiz engine and the AI provider."
        />
      </div>

      <BackendNote>
        Questions are written only from extracted topic content. This build does not invent questions
        from the file name.
      </BackendNote>

      <OutputEmpty
        title="No practice questions generated"
        description="Generated questions, answer checks and source references appear here after the quiz engine is connected."
      />
    </div>
  );
}

/* ------------------------------ Ask your PDF ---------------------------- */

function AskTool({ document }: { document: LocalDocument | null }) {
  const [question, setQuestion] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  if (!document) return <RequiresDocument />;
  const canAsk = question.trim().length >= 2;

  return (
    <div className="space-y-3.5">
      <BackendNote>
        Grounded answers need retrieval over document chunks and the AI provider. Until then, no
        question is sent and no answer is written.
      </BackendNote>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!canAsk) return;
          setNotice(
            "No question was sent. Answers require document retrieval and the AI service, so your draft is kept here.",
          );
        }}
        className="space-y-2"
      >
        <Label htmlFor="ask-question" className="text-[12px] font-semibold">
          Ask a question about {document.original_filename}
        </Label>
        <Textarea
          id="ask-question"
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
            setNotice(null);
          }}
          placeholder="e.g., Why does a TLB miss increase latency?"
          className="min-h-[90px] text-[12px]"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10.5px] text-foreground-muted">
            {canAsk
              ? "Draft checked on this device. Send stays local until the backend exists."
              : "Write at least 2 characters to enable the ask button."}
          </p>
          <div className="flex items-center gap-1.5">
            {question ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuestion("");
                  setNotice(null);
                }}
              >
                Clear draft
              </Button>
            ) : null}
            <Button type="submit" size="sm" disabled={!canAsk}>
              Ask document
            </Button>
          </div>
        </div>
      </form>

      {notice ? (
        <div
          role="alert"
          className="rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-[11px] leading-relaxed text-warning"
        >
          {notice}
        </div>
      ) : null}

      <OutputEmpty
        title="No grounded answer yet"
        description="Answers will quote document and page references from your material. Unsupported answers are refused."
      />
    </div>
  );
}

/* ---------------------------- Compare documents ------------------------- */

function CompareTool({ documents }: { documents: LocalDocument[] }) {
  const [firstId, setFirstId] = useState(documents[0]?.id ?? "");
  const [secondId, setSecondId] = useState(documents[1]?.id ?? "");

  if (documents.length < 2) {
    return (
      <div className="space-y-3.5">
        <BackendNote>
          Comparing documents needs processed text for both files. This build stores file details
          only.
        </BackendNote>
        <OutputEmpty
          icon={<GitCompare aria-hidden="true" className="h-4 w-4" />}
          title="Add a second document"
          description="Document comparison needs two documents saved on this device. Add another file in My Library to prepare a comparison."
        />
        <Button asChild variant="secondary" size="sm">
          <Link to="/library">Open My Library</Link>
        </Button>
      </div>
    );
  }

  const sameDocument = firstId === secondId && firstId !== "";

  return (
    <div className="space-y-3.5">
      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="compare-first">
            First document
          </label>
          <select
            id="compare-first"
            value={firstId}
            onChange={(event) => setFirstId(event.target.value)}
            className={SELECT_CLASS}
          >
            {documents.map((document) => (
              <option key={document.id} value={document.id}>
                {document.original_filename}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-8 w-8"
          aria-label="Swap documents"
          onClick={() => {
            setFirstId(secondId);
            setSecondId(firstId);
          }}
        >
          <ArrowLeftRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Button>
        <div>
          <label className="eyebrow mb-1.5 block" htmlFor="compare-second">
            Second document
          </label>
          <select
            id="compare-second"
            value={secondId}
            onChange={(event) => setSecondId(event.target.value)}
            className={SELECT_CLASS}
          >
            {documents.map((document) => (
              <option key={document.id} value={document.id}>
                {document.original_filename}
              </option>
            ))}
          </select>
        </div>
      </div>

      {sameDocument ? (
        <p className="text-[10.5px] text-warning">Choose two different documents to compare.</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[10.5px] text-foreground-muted">
          Overlapping topics, differences and missing concepts will be listed side by side.
        </p>
        <DisabledGenerate
          label="Compare documents"
          reason="Comparison needs processed text from both documents and the AI provider."
          icon={<GitCompare aria-hidden="true" className="h-3.5 w-3.5" />}
        />
      </div>

      <BackendNote>
        Both files are validated locally, but neither has been uploaded or processed. No comparison
        can be produced from file names.
      </BackendNote>

      <OutputEmpty
        icon={<GitCompare aria-hidden="true" className="h-4 w-4" />}
        title="No comparison yet"
        description="Shared topics, differences and concepts missing from one document will appear here with source references."
      />
    </div>
  );
}

/* ------------------------------ Exam prep ------------------------------- */

const EXAM_STEPS = [
  { tool: "glossary" as const, title: "Key definitions", detail: "Technical terms with simple explanations." },
  { tool: "practice" as const, title: "Topic-wise practice", detail: "MCQs, short answers and conceptual questions." },
  { tool: "study-guide" as const, title: "Revision notes", detail: "Editable study guide for this document." },
  { tool: "flashcards" as const, title: "Recall cards", detail: "Question-and-answer cards for active recall." },
];

function ExamPrepTool({ onSelectTool }: { onSelectTool: (tool: IntelligenceToolId) => void }) {
  return (
    <div className="space-y-3.5">
      <BackendNote>
        Exam preparation gathers material from the other tools. It never claims to predict actual
        examination questions.
      </BackendNote>

      <ol className="grid gap-2 sm:grid-cols-2">
        {EXAM_STEPS.map((step, index) => (
          <li key={step.tool} className="rounded-xl border border-border bg-canvas/35 p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full border border-border font-mono text-[9px] text-foreground-muted">
                {index + 1}
              </span>
              <p className="text-[12px] font-semibold text-foreground">{step.title}</p>
            </div>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-foreground-secondary">
              {step.detail}
            </p>
            <button
              type="button"
              className="link-quiet mt-2"
              onClick={() => onSelectTool(step.tool)}
            >
              Open {step.title.toLowerCase()}
            </button>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[10.5px] text-foreground-muted">
          A ready exam pack needs extracted topics, definitions and practice questions.
        </p>
        <DisabledGenerate
          label="Build exam pack"
          reason="Exam packs need document processing and the AI provider."
        />
      </div>
    </div>
  );
}

/* --------------------------- Explain this passage ----------------------- */

function ExplainTool({ document }: { document: LocalDocument | null }) {
  const [passage, setPassage] = useState("");
  const [style, setStyle] = useState("simpler");
  const [notice, setNotice] = useState<string | null>(null);

  if (!document) return <RequiresDocument />;
  const canExplain = passage.trim().length >= 10;

  return (
    <div className="space-y-3.5">
      <BackendNote>
        Simplified explanations and examples need the AI provider. Your passage stays in this form
        and is not sent anywhere.
      </BackendNote>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!canExplain) return;
          setNotice(
            "No explanation was generated. The AI service is not connected, so your passage is kept here.",
          );
        }}
        className="space-y-2.5"
      >
        <div>
          <Label htmlFor="explain-passage" className="mb-1 block text-[12px] font-semibold">
            Passage from {document.original_filename}
          </Label>
          <Textarea
            id="explain-passage"
            value={passage}
            onChange={(event) => {
              setPassage(event.target.value);
              setNotice(null);
            }}
            placeholder="Paste a paragraph you want explained in simpler words…"
            className="min-h-[110px] text-[12px]"
          />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:w-56">
            <label className="eyebrow mb-1.5 block" htmlFor="explain-style">
              Explanation style
            </label>
            <select
              id="explain-style"
              value={style}
              onChange={(event) => setStyle(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="simpler">Simpler language</option>
              <option value="example">With an example</option>
              <option value="steps">Step by step</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            {passage ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPassage("");
                  setNotice(null);
                }}
              >
                Clear passage
              </Button>
            ) : null}
            <Button type="submit" size="sm" disabled={!canExplain}>
              Explain passage
            </Button>
          </div>
        </div>
        <p className="text-[10.5px] text-foreground-muted">
          {canExplain
            ? "Passage ready. The button checks the text only until the backend exists."
            : "Paste at least 10 characters to enable the button."}
        </p>
      </form>

      {notice ? (
        <div
          role="alert"
          className="rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-[11px] leading-relaxed text-warning"
        >
          {notice}
        </div>
      ) : null}

      <div className="rounded-lg border border-border bg-canvas/35 px-3 py-2.5 text-[10.5px] leading-relaxed text-foreground-muted">
        <span className="font-semibold text-foreground-secondary">Source reference:</span>{" "}
        {document.original_filename} ({formatFileSize(document.file_size_bytes)}). Page numbers become
        available after text extraction.
      </div>

      <OutputEmpty
        title="No explanation yet"
        description={
          style === "example"
            ? "A simpler explanation with a worked example will appear here, tied to the source passage."
            : style === "steps"
              ? "A step-by-step explanation will appear here, tied to the source passage."
              : "A simpler explanation will appear here, tied to the source passage."
        }
      />
    </div>
  );
}

/* ----------------------------- Knowledge gaps --------------------------- */

function GapsTool() {
  return (
    <div className="space-y-3.5">
      <BackendNote>
        Gap detection compares concepts that are referenced with how fully they are explained. It
        runs during document analysis. Unverified AI assumptions are never presented as gaps.
      </BackendNote>
      <OutputEmpty
        title="No knowledge gaps detected"
        description="Concepts that are mentioned but not explained, and missing prerequisites, will be flagged here with their source pages."
      />
    </div>
  );
}

/* ------------------------------- Renderer ------------------------------- */

export function IntelligenceTools(props: ToolPanelProps) {
  const { tool, document, documents, onSelectTool } = props;

  switch (tool) {
    case "summary":
      return <SummaryTool />;
    case "keywords":
      return <KeywordsTool />;
    case "glossary":
      return <GlossaryTool />;
    case "formulas":
      return <FormulasTool />;
    case "concept-map":
      return <ConceptMapTool />;
    case "tables":
      return <TablesTool />;
    case "study-guide":
      return (
        <StudyGuideTool
          document={document}
          noteDraft={props.noteDraft}
          onNoteDraftChange={props.onNoteDraftChange}
          noteChanged={props.noteChanged}
          onSaveNote={props.onSaveNote}
          noteSaving={props.noteSaving}
        />
      );
    case "flashcards":
      return <FlashcardsTool document={document} />;
    case "practice":
      return <PracticeTool />;
    case "ask":
      return <AskTool document={document} />;
    case "compare":
      return <CompareTool documents={documents} />;
    case "exam-prep":
      return <ExamPrepTool onSelectTool={onSelectTool} />;
    case "explain":
      return <ExplainTool document={document} />;
    case "gaps":
      return <GapsTool />;
    default:
      return <SummaryTool />;
  }
}

export function DepthBadge({ depth }: { depth: ExplanationDepth }) {
  return <Badge variant="secondary">Depth: {DEPTH_LABEL[depth]}</Badge>;
}
