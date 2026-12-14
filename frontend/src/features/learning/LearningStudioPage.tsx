import { useEffect, useState } from "react";
import { BookOpen, FileText, Layers3, NotebookPen, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/common/StateViews";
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
import {
  useDocuments,
  usePreferences,
  useStudyNote,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { ExplanationDepth } from "@/types/domain";
import { formatFileSize } from "@/utils/formatters";

const DEPTH_OPTIONS: Array<{ value: ExplanationDepth; label: string }> = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "exam_focused", label: "Exam focus" },
];

const LESSON_SECTIONS = [
  { label: "Core intuition", detail: "The idea explained in plain terms." },
  { label: "Key principles", detail: "Definitions and rules that hold the topic together." },
  { label: "Worked examples", detail: "Guided steps with page references." },
  { label: "Takeaways", detail: "A short summary you can review later." },
] as const;

export function LearningStudioPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const { data: documents } = useDocuments();
  const [depth, setDepth] = useState<ExplanationDepth>(preferences.defaultExplanationDepth);
  const [documentId, setDocumentId] = useState<string>("");

  const selectedDocument = documents.find((document) => document.id === documentId) ?? null;
  const { note, save } = useStudyNote(selectedDocument?.id);
  const [noteDraft, setNoteDraft] = useState("");

  useEffect(() => {
    setNoteDraft(note ?? "");
  }, [note, documentId]);

  const noteChanged = noteDraft !== (note ?? "");

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-5 xl:flex-row xl:items-end">
        <div className="max-w-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-teal">Source-grounded study</p>
          <h2 className="mt-1.5 font-heading text-xl font-bold tracking-tight text-foreground">Bring a concept into focus</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-foreground-secondary">
            Read from your material, then shape an explanation at the depth that suits your study session.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">Explanation depth</p>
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
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(320px,0.94fr)_minmax(390px,1.06fr)]">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex min-h-[68px] items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-elevated text-foreground-secondary">
                <FileText aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Source reader</h3>
                <p className="mt-0.5 text-[10px] text-foreground-muted">
                  {selectedDocument ? selectedDocument.original_filename : "No document open"}
                </p>
              </div>
            </div>
            {selectedDocument ? <Badge variant="warning">Not uploaded</Badge> : null}
          </header>

          <div className="flex flex-1 flex-col gap-5 p-5 sm:p-6">
            <div className="space-y-1.5">
              <Label htmlFor="studio-source">Source document</Label>
              <Select
                value={documentId}
                onValueChange={setDocumentId}
                disabled={documents.length === 0}
              >
                <SelectTrigger id="studio-source">
                  <SelectValue placeholder={documents.length === 0 ? "No saved documents" : "Choose a document"} />
                </SelectTrigger>
                <SelectContent>
                  {documents.map((document) => (
                    <SelectItem key={document.id} value={document.id}>
                      {document.original_filename}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedDocument ? (
              <div className="rounded-xl border border-border bg-canvas/35 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                  Selected source
                </p>
                <p className="mt-2 break-all text-[12px] font-semibold text-foreground">
                  {selectedDocument.original_filename}
                </p>
                <p className="mt-1 text-[11px] text-foreground-secondary">
                  {formatFileSize(selectedDocument.file_size_bytes)} ·{" "}
                  {selectedDocument.file_type.toUpperCase()}
                </p>
                <p className="mt-3 border-t border-border pt-3 text-[10px] leading-relaxed text-foreground-muted">
                  The file itself is not stored in this browser, so no page preview is possible. Text
                  extraction and page citations arrive with the document service.
                </p>
              </div>
            ) : (
              <EmptyState
                className="min-h-0 border-0 bg-transparent px-3 py-6"
                icon={<FileText className="h-5 w-5" />}
                title={documents.length === 0 ? "No source selected" : "Choose a source document"}
                description={
                  documents.length === 0
                    ? "Add study material in My Library first. File details are saved on this device."
                    : "Pick one of the documents saved on this device to keep it beside the lesson."
                }
                action={
                  documents.length === 0 ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link to="/library">Browse My Library</Link>
                    </Button>
                  ) : null
                }
              />
            )}

            <div className="mt-auto space-y-2 rounded-xl border border-border bg-canvas/35 p-4">
              <div className="flex items-center gap-2">
                <NotebookPen aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
                <p className="text-[11px] font-semibold text-foreground">Study notes</p>
              </div>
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
                className="min-h-[104px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] text-foreground-muted">Notes are saved in this browser only.</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!selectedDocument || !noteChanged}
                  onClick={() => {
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
                  }}
                >
                  Save note
                </Button>
              </div>
            </div>
          </div>

          <footer className="flex items-center gap-2 border-t border-border px-5 py-3 text-[10px] text-foreground-muted sm:px-6">
            <Layers3 aria-hidden="true" className="h-3.5 w-3.5" />
            Page citations will link back to this reader.
          </footer>
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex min-h-[68px] items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary-soft">
                <BookOpen aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Lesson workspace</h3>
                <p className="mt-0.5 text-[10px] text-foreground-muted">
                  {DEPTH_OPTIONS.find((option) => option.value === depth)?.label} explanation
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-foreground-muted">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-primary-soft" />
              Needs AI service
            </span>
          </header>

          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-5 sm:p-6">
            <EmptyState
              className="w-full min-h-0 border-0 bg-transparent px-3 py-4"
              icon={<BookOpen className="h-5 w-5" />}
              title="No lesson generated"
              description={
                selectedDocument
                  ? `"${selectedDocument.original_filename}" is selected. Lesson generation needs the AI service, so no text is written here yet.`
                  : "Choose a source document first. Lesson generation needs the AI service, so no text is written here yet."
              }
              action={
                <Button
                  type="button"
                  variant="secondary"
                  disabled
                  title="Lesson generation needs the Phase 5 AI service."
                >
                  <Sparkles aria-hidden="true" className="h-4 w-4" />
                  Generate lesson
                </Button>
              }
            />

            <div className="w-full max-w-sm rounded-xl border border-border bg-canvas/35 p-4 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                A lesson will include
              </p>
              <ol className="mt-3 space-y-2.5">
                {LESSON_SECTIONS.map((section, index) => (
                  <li key={section.label} className="flex gap-2.5">
                    <span className="mt-0.5 font-mono text-[10px] text-foreground-muted">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-foreground-secondary">{section.label}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-muted">{section.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <footer className="border-t border-border px-5 py-3 text-[10px] leading-relaxed text-foreground-muted sm:px-6">
            Lesson generation needs an AI provider and document processing. Both arrive in Phase 5.
            No lesson text is simulated.
          </footer>
        </div>
      </section>
    </div>
  );
}
