import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  KeyRound,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Sigma,
  Sparkles,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { IntelligenceTools } from "@/features/learning/IntelligenceTools";
import {
  getIntelligenceTool,
  INTELLIGENCE_TOOL_GROUPS,
  INTELLIGENCE_TOOLS,
  TOOL_IDS,
  type IntelligenceToolId,
} from "@/features/learning/intelligence";
import {
  useDocuments,
  useFlashcards,
  usePreferences,
  useStudyNote,
  useSubjects,
  useTouchDocument,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { ExplanationDepth } from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatFileSize } from "@/utils/formatters";

const DEPTH_OPTIONS: Array<{ value: ExplanationDepth; label: string }> = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "exam_focused", label: "Exam focus" },
];

export function LearningStudioPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const { data: documents } = useDocuments();
  const { data: subjects } = useSubjects();
  const [searchParams, setSearchParams] = useSearchParams();

  const [depth, setDepth] = useState<ExplanationDepth>(preferences.defaultExplanationDepth);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);

  const docParam = searchParams.get("doc") ?? "";
  const selectedDocument = documents.find((document) => document.id === docParam) ?? null;
  const toolParam = searchParams.get("tool");
  const tool = getIntelligenceTool(
    TOOL_IDS.includes(toolParam as IntelligenceToolId) ? toolParam : "summary",
  );
  const ToolIcon = tool.icon;

  const { note, save } = useStudyNote(selectedDocument?.id);
  const { data: flashcards } = useFlashcards(selectedDocument?.id);
  const touchDocument = useTouchDocument();
  const [noteDraft, setNoteDraft] = useState("");
  const touchedRef = useRef("");

  const selectedSubject = selectedDocument
    ? subjects.find((subject) => subject.id === selectedDocument.subject_id)
    : null;

  useEffect(() => {
    setNoteDraft(note ?? "");
  }, [note, selectedDocument?.id]);

  useEffect(() => {
    if (!selectedDocument) return;
    if (touchedRef.current === selectedDocument.id) return;
    touchedRef.current = selectedDocument.id;
    touchDocument.mutate(selectedDocument.id);
    // The ref guard stops a second touch when the documents query refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDocument?.id]);

  const updateParams = (next: { doc?: string; tool?: IntelligenceToolId }) => {
    const params = new URLSearchParams(searchParams);
    if (next.doc !== undefined) {
      if (next.doc) params.set("doc", next.doc);
      else params.delete("doc");
    }
    if (next.tool) params.set("tool", next.tool);
    setSearchParams(params, { replace: true });
  };

  const handleSelectDocument = (documentId: string) => {
    updateParams({ doc: documentId });
  };

  const noteChanged = noteDraft !== (note ?? "");

  const handleSaveNote = () => {
    if (!selectedDocument) return;
    save.mutate(
      { documentId: selectedDocument.id, text: noteDraft },
      {
        onSuccess: () => {
          toast({
            variant: "success",
            title: "Note saved on this device",
            description: "It stays in this browser and is not synced to an account.",
          });
        },
        onError: () => {
          toast({
            variant: "error",
            title: "Note was not saved",
            description: "This browser blocked local storage.",
          });
        },
      },
    );
  };

  const gridClass = cn(
    "grid min-w-0 gap-4",
    leftOpen && rightOpen && "xl:grid-cols-[236px_minmax(0,1fr)_296px]",
    leftOpen && !rightOpen && "xl:grid-cols-[236px_minmax(0,1fr)]",
    !leftOpen && rightOpen && "xl:grid-cols-[minmax(0,1fr)_296px]",
    !leftOpen && !rightOpen && "xl:grid-cols-1",
  );

  return (
    <div className="space-y-4">
      {/* Workspace header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <p className="eyebrow text-teal">Document analysis and study workspace</p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="truncate font-heading text-[20px] font-bold leading-tight text-foreground">
              {selectedDocument ? selectedDocument.original_filename : "Bring a concept into focus"}
            </h2>
            {selectedDocument ? (
              <>
                <Badge variant="cyan">Validated locally</Badge>
                <Badge variant="warning">Not uploaded</Badge>
              </>
            ) : null}
          </div>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            {selectedDocument
              ? `Using ${selectedDocument.original_filename} as the source. Choose a tool to see its controls, its local parts and what still needs the backend.`
              : "Select a document, then open its summary, glossary, formulas, flashcards and other document-intelligence tools."}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <p className="eyebrow">Explanation depth</p>
            <Tabs value={depth} onValueChange={(value) => setDepth(value as ExplanationDepth)}>
              <TabsList aria-label="Explanation depth">
                {DEPTH_OPTIONS.map((option) => (
                  <TabsTrigger key={option.value} value={option.value}>
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <div className="hidden items-center gap-1 xl:flex">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="h-8 w-8"
              aria-label={leftOpen ? "Hide navigation panel" : "Show navigation panel"}
              aria-pressed={!leftOpen}
              onClick={() => setLeftOpen((value) => !value)}
            >
              <PanelLeft aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="h-8 w-8"
              aria-label={rightOpen ? "Hide context panel" : "Show context panel"}
              aria-pressed={!rightOpen}
              onClick={() => setRightOpen((value) => !value)}
            >
              <PanelRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </section>

      <div className={gridClass}>
        {/* Left: sources, chapters, tools */}
        <aside
          className={cn("min-w-0 space-y-3", !leftOpen && "xl:hidden")}
          aria-label="Studio navigation"
        >
          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">Sources</h2>
              <span className="meta normal-case tracking-normal">
                {documents.length} on device
              </span>
            </div>
            <div className="space-y-2 p-3">
              <Label htmlFor="studio-source" className="text-[11px]">
                Source document
              </Label>
              <Select
                value={selectedDocument?.id ?? ""}
                onValueChange={handleSelectDocument}
                disabled={documents.length === 0}
              >
                <SelectTrigger id="studio-source">
                  <SelectValue
                    placeholder={documents.length === 0 ? "No saved documents" : "Choose a document"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {documents.map((document) => (
                    <SelectItem key={document.id} value={document.id}>
                      {document.original_filename}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {documents.length === 0 ? (
                <div className="space-y-2 pt-1">
                  <p className="text-[10.5px] leading-relaxed text-foreground-muted">
                    No documents on this device yet. File details are saved when you add material in
                    My Library.
                  </p>
                  <Button asChild variant="secondary" size="sm" className="w-full">
                    <Link to="/library">Browse My Library</Link>
                  </Button>
                </div>
              ) : (
                <ul className="max-h-52 space-y-0.5 overflow-y-auto pt-1">
                  {documents.map((document) => {
                    const active = document.id === selectedDocument?.id;
                    const subject = subjects.find((item) => item.id === document.subject_id);
                    return (
                      <li key={document.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectDocument(document.id)}
                          aria-pressed={active}
                          className={cn(
                            "w-full rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            active
                              ? "border-primary/40 bg-primary/10"
                              : "border-transparent hover:bg-elevated/60",
                          )}
                        >
                          <p className="truncate text-[11.5px] font-semibold text-foreground">
                            {document.original_filename}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-foreground-muted">
                            {subject ? subject.name : "No subject"} · {document.file_type.toUpperCase()} ·{" "}
                            {formatFileSize(document.file_size_bytes)}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Chapters &amp; topics
              </h2>
              <Badge variant="secondary">Not extracted</Badge>
            </div>
            <p className="px-3.5 py-3 text-[10.5px] leading-relaxed text-foreground-muted">
              Chapter and topic navigation appears after text processing. File bytes are not stored
              in this browser, so there is no page preview yet.
            </p>
          </section>

          <nav
            className="panel hidden overflow-hidden xl:block"
            aria-label="Document intelligence tools"
          >
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Intelligence tools
              </h2>
              <span className="meta">{INTELLIGENCE_TOOLS.length}</span>
            </div>
            <div className="p-1.5">
              {INTELLIGENCE_TOOL_GROUPS.map((group) => (
                <div key={group} className="mb-1.5 last:mb-0">
                  <p className="px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-foreground-muted">
                    {group}
                  </p>
                  <ul>
                    {INTELLIGENCE_TOOLS.filter((item) => item.group === group).map((item) => {
                      const Icon = item.icon;
                      const active = item.id === tool.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => updateParams({ tool: item.id })}
                            aria-pressed={active}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              active
                                ? "bg-primary/10 text-foreground"
                                : "text-foreground-secondary hover:bg-elevated hover:text-foreground",
                            )}
                          >
                            <Icon
                              aria-hidden="true"
                              className={cn(
                                "h-3.5 w-3.5 shrink-0",
                                active ? "text-primary-soft" : "text-foreground-muted",
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                            {item.availability === "local-part" ? (
                              <span
                                className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-teal"
                                title="Has a working local part"
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <p className="border-t border-border px-3.5 py-2 text-[10px] text-foreground-muted">
              A teal dot marks a tool with a working local part.
            </p>
          </nav>
        </aside>

        {/* Centre: tool workspace */}
        <div className="min-w-0 space-y-3">
          <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hidden xl:hidden">
            {INTELLIGENCE_TOOLS.map((item) => {
              const Icon = item.icon;
              const active = item.id === tool.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updateParams({ tool: item.id })}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                    active
                      ? "border-primary/40 bg-primary/10 text-foreground"
                      : "border-border bg-surface text-foreground-secondary",
                  )}
                >
                  <Icon aria-hidden="true" className="h-3 w-3" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <section className="panel overflow-hidden">
            <header className="flex flex-col gap-2.5 border-b border-border px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary-soft">
                  <ToolIcon aria-hidden="true" className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="eyebrow">
                    {tool.group} · Document intelligence
                  </p>
                  <h2 className="mt-0.5 font-heading text-[15px] font-bold text-foreground">
                    {tool.label}
                  </h2>
                  <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-foreground-secondary">
                    {tool.description}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Badge variant={tool.availability === "local-part" ? "cyan" : "secondary"}>
                  {tool.availability === "local-part" ? "Partly local" : "Needs backend"}
                </Badge>
                <span className="meta normal-case tracking-normal">
                  Depth: {DEPTH_OPTIONS.find((option) => option.value === depth)?.label}
                </span>
              </div>
            </header>

            <div className="p-4 sm:p-5">
              <IntelligenceTools
                tool={tool.id}
                document={selectedDocument}
                documents={documents}
                depth={depth}
                onSelectTool={(id) => updateParams({ tool: id })}
                noteDraft={noteDraft}
                onNoteDraftChange={setNoteDraft}
                noteChanged={noteChanged}
                onSaveNote={handleSaveNote}
                noteSaving={save.isPending}
              />
            </div>

            <footer className="border-t border-border px-4 py-2.5 text-[10px] leading-relaxed text-foreground-muted">
              {tool.dependency}
            </footer>
          </section>
        </div>

        {/* Right: contextual panel */}
        <aside
          className={cn("min-w-0 space-y-3", !rightOpen && "xl:hidden")}
          aria-label="Source context"
        >
          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <div>
                <p className="eyebrow">Source context</p>
                <h2 className="mt-0.5 font-heading text-[12.5px] font-bold text-foreground">
                  Selected source
                </h2>
              </div>
              {selectedDocument ? <Badge variant="warning">Not uploaded</Badge> : null}
            </div>
            {selectedDocument ? (
              <div className="space-y-2 p-3.5">
                <p className="break-all text-[12px] font-semibold leading-snug text-foreground">
                  {selectedDocument.original_filename}
                </p>
                <p className="text-[10.5px] text-foreground-secondary">
                  {formatFileSize(selectedDocument.file_size_bytes)} ·{" "}
                  {selectedDocument.file_type.toUpperCase()} ·{" "}
                  {selectedSubject ? selectedSubject.name : "No subject"}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <Badge variant="cyan">Validated locally</Badge>
                  <Badge variant="secondary">Not processed</Badge>
                </div>
                <p className="border-t border-border pt-2.5 text-[10px] leading-relaxed text-foreground-muted">
                  File details are stored locally. Text extraction and page citations arrive with
                  the document service.
                </p>
                <Button asChild variant="ghost" size="sm" className="w-full justify-start px-0">
                  <Link to="/library">
                    <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
                    Manage in My Library
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="px-3.5 py-4 text-[11px] leading-relaxed text-foreground-secondary">
                Choose a source document to attach notes, flashcards and analysis to it.
              </p>
            )}
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <div className="flex items-center gap-2">
                <NotebookPen aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
                <h2 className="font-heading text-[12.5px] font-bold text-foreground">Study notes</h2>
              </div>
              {noteChanged ? (
                <Badge variant="warning">Unsaved</Badge>
              ) : (
                <Badge variant="secondary">Saved</Badge>
              )}
            </div>
            <div className="space-y-2 p-3.5">
              <Label className="sr-only" htmlFor="studio-notes">
                Study notes for the selected document
              </Label>
              <Textarea
                id="studio-notes"
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                disabled={!selectedDocument}
                placeholder={
                  selectedDocument
                    ? "Write what you want to remember about this source…"
                    : "Choose a document to take notes."
                }
                className="min-h-[116px] text-[12px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] text-foreground-muted">Notes are saved in this browser only.</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!selectedDocument || !noteChanged || save.isPending}
                  onClick={handleSaveNote}
                >
                  Save note
                </Button>
              </div>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Extracted knowledge
              </h2>
              <Badge variant="secondary">Not extracted</Badge>
            </div>
            <ul className="divide-y divide-border/70 text-[10.5px]">
              <li className="flex items-center justify-between px-3.5 py-2">
                <span className="flex items-center gap-1.5 text-foreground-secondary">
                  <KeyRound aria-hidden="true" className="h-3 w-3 text-foreground-muted" />
                  Keywords
                </span>
                <span className="text-foreground-muted">None yet</span>
              </li>
              <li className="flex items-center justify-between px-3.5 py-2">
                <span className="flex items-center gap-1.5 text-foreground-secondary">
                  <BookOpen aria-hidden="true" className="h-3 w-3 text-foreground-muted" />
                  Glossary terms
                </span>
                <span className="text-foreground-muted">None yet</span>
              </li>
              <li className="flex items-center justify-between px-3.5 py-2">
                <span className="flex items-center gap-1.5 text-foreground-secondary">
                  <Sigma aria-hidden="true" className="h-3 w-3 text-foreground-muted" />
                  Formulas
                </span>
                <span className="text-foreground-muted">None yet</span>
              </li>
              <li className="flex items-center justify-between px-3.5 py-2">
                <span className="flex items-center gap-1.5 text-foreground-secondary">
                  <Sparkles aria-hidden="true" className="h-3 w-3 text-foreground-muted" />
                  Flashcards
                </span>
                <span className="text-foreground-secondary">
                  {selectedDocument
                    ? `${flashcards.length} saved`
                    : "Choose a document"}
                </span>
              </li>
            </ul>
          </section>

          <section className="panel p-3.5">
            <div className="flex items-center gap-2">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-primary-soft" />
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">AI assistance</h2>
            </div>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-foreground-muted">
              Ask your PDF and Explain this passage are open in the centre panel. Both stay local
              until retrieval and an AI provider are connected.
            </p>
          </section>
        </aside>
      </div>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Learning Studio uses the file details saved on this device. Document-intelligence results,
        page citations and AI explanations need the document pipeline and an AI provider; no result
        is simulated.
      </p>
    </div>
  );
}
