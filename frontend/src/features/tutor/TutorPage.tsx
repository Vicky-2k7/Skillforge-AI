import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUp, Bot, FileText, Lightbulb, RotateCcw } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { TutorHintBadge } from "@/components/common/TutorHintBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDocuments, usePreferences, useSubjects } from "@/hooks/useWorkspaceStore";
import type { TutorHintStrictness, TutorMode } from "@/types/domain";

const promptSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Enter a question or reasoning step first.")
    .max(2000, "Use 2000 characters or fewer."),
});

type PromptValues = z.infer<typeof promptSchema>;

const MODE_LABELS: Record<TutorMode, string> = {
  socratic: "Socratic",
  concept_check: "Concept check",
  exam_prep: "Exam prep",
};

const MODE_INFO: Record<
  TutorMode,
  { summary: string; stages: Array<{ title: string; detail: string }> }
> = {
  socratic: {
    summary: "Guided questions help you reach the answer yourself.",
    stages: [
      { title: "Share your reasoning", detail: "Start with what you think is happening." },
      { title: "Follow the next question", detail: "Work through one idea at a time." },
      { title: "Explain it your way", detail: "Say the idea back in your own words." },
    ],
  },
  concept_check: {
    summary: "Short checks that test one concept at a time.",
    stages: [
      { title: "Name the concept", detail: "State the idea being checked." },
      { title: "Answer the check", detail: "Explain it briefly with an example." },
      { title: "Close the gap", detail: "Fix the part that was uncertain." },
    ],
  },
  exam_prep: {
    summary: "Practise explaining ideas in exam-style wording.",
    stages: [
      { title: "Choose a topic", detail: "Pick material from your sources." },
      { title: "Answer the question", detail: "Write the answer you would give in an exam." },
      { title: "Check the reasoning", detail: "Compare against the key points and marks." },
    ],
  },
};

const GUIDANCE_LABEL: Record<TutorHintStrictness, string> = {
  socratic: "Socratic · questions before answers",
  guided: "Guided · progressive hints",
  concise: "Concise · direct explanations",
};

const TUTOR_SESSION_KEY = "skillforge.session.tutor";

interface TutorSessionState {
  mode: TutorMode;
  documentId: string;
  topic: string;
}

function readTutorSession(): TutorSessionState {
  const fallback: TutorSessionState = { mode: "socratic", documentId: "", topic: "" };
  try {
    const raw = window.sessionStorage.getItem(TUTOR_SESSION_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TutorSessionState>;
    return {
      mode:
        parsed.mode === "concept_check" || parsed.mode === "exam_prep" || parsed.mode === "socratic"
          ? parsed.mode
          : "socratic",
      documentId: typeof parsed.documentId === "string" ? parsed.documentId : "",
      topic: typeof parsed.topic === "string" ? parsed.topic : "",
    };
  } catch {
    return fallback;
  }
}

const NATIVE_SELECT_CLASS =
  "h-9 w-full rounded-[10px] border border-border bg-canvas/70 px-3 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

export function TutorPage() {
  const { data: documents } = useDocuments();
  const { data: subjects } = useSubjects();
  const { data: preferences } = usePreferences();

  const [session, setSession] = useState<TutorSessionState>(readTutorSession);
  const [notice, setNotice] = useState<string | null>(null);

  const { mode, documentId, topic } = session;
  const updateSession = (patch: Partial<TutorSessionState>) =>
    setSession((current) => ({ ...current, ...patch }));

  useEffect(() => {
    try {
      window.sessionStorage.setItem(TUTOR_SESSION_KEY, JSON.stringify(session));
    } catch {
      // Session storage is optional; the mode still stays for this page visit.
    }
  }, [session]);

  const sourceDocument = documents.find((document) => document.id === documentId) ?? null;
  const sourceSubject = sourceDocument
    ? subjects.find((subject) => subject.id === sourceDocument.subject_id)
    : null;
  const modeInfo = MODE_INFO[mode];

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<PromptValues>({
    resolver: zodResolver(promptSchema),
    defaultValues: { message: "" },
  });

  const messageValue = watch("message") ?? "";
  const canSend = messageValue.trim().length > 0;

  const onSendMessage = () => {
    setNotice(
      `No message was sent. The tutor service is not configured, so your ${MODE_LABELS[mode].toLowerCase()} prompt was only checked. Your draft is kept.`,
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <p className="eyebrow text-primary-soft">Guided learning environment</p>
          <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
            Think it through, together
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Explain your current thinking. The tutor is designed to guide the next step instead of
            revealing the answer too soon.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="eyebrow">Learning mode</p>
          <Tabs value={mode} onValueChange={(value) => updateSession({ mode: value as TutorMode })}>
            <TabsList aria-label="Tutor session style">
              <TabsTrigger value="socratic">Socratic</TabsTrigger>
              <TabsTrigger value="concept_check">Concept check</TabsTrigger>
              <TabsTrigger value="exam_prep">Exam prep</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </section>

      <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3.5 py-2.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
        <p className="text-[11px] leading-relaxed text-warning">
          Tutor replies need an AI provider and a backend session. Nothing you type is sent, and no
          sample answer is shown. Prompts are checked on this device only.
        </p>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
        {/* Conversation environment */}
        <section className="panel flex min-w-0 flex-col overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary-soft">
                <Bot aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-heading text-[13px] font-bold text-foreground">
                  Tutor conversation
                </h3>
                <p className="text-[10px] text-foreground-muted">
                  {MODE_LABELS[mode]} mode · {modeInfo.summary}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary">No session yet</Badge>
              <Badge variant="cyan">{MODE_LABELS[mode]}</Badge>
            </div>
          </header>

          {/* Context bar */}
          <div className="grid gap-2.5 border-b border-border bg-canvas/30 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-1">
              <Label htmlFor="tutor-source" className="text-[10.5px] text-foreground-secondary">
                Source document
              </Label>
              <select
                id="tutor-source"
                value={sourceDocument ? sourceDocument.id : ""}
                onChange={(event) => updateSession({ documentId: event.target.value })}
                className={NATIVE_SELECT_CLASS}
                disabled={documents.length === 0}
              >
                <option value="">
                  {documents.length === 0 ? "No documents on this device" : "No source selected"}
                </option>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.original_filename}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="tutor-topic" className="text-[10.5px] text-foreground-secondary">
                Topic
              </Label>
              <input
                id="tutor-topic"
                value={topic}
                onChange={(event) => updateSession({ topic: event.target.value })}
                placeholder="e.g., Page replacement"
                className={NATIVE_SELECT_CLASS}
              />
            </div>
          </div>

          <div className="flex min-h-[250px] flex-1 flex-col items-center justify-center px-5 py-8 text-center">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
              <Bot aria-hidden="true" className="h-4 w-4" />
            </span>
            <p className="font-heading text-[13px] font-bold text-foreground">
              {sourceDocument
                ? `Ready to work on ${sourceDocument.original_filename}`
                : "Start with a topic from your materials"}
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-[11.5px] leading-relaxed text-foreground-secondary">
              A real guided conversation appears here when the tutor service is connected. No sample
              AI replies are shown.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {documents.length === 0 ? (
                <Button asChild variant="secondary" size="sm">
                  <Link to="/library">Add study material</Link>
                </Button>
              ) : (
                <p className="text-[10.5px] text-foreground-muted">
                  {documents.length} source document{documents.length === 1 ? "" : "s"} on this device
                </p>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSubmit(onSendMessage)}
            noValidate
            className="border-t border-border bg-canvas/30 p-3.5 sm:p-4"
          >
            <div className="flex items-end gap-2.5 rounded-xl border border-border bg-canvas/65 p-2 pl-3.5 transition-colors focus-within:border-primary/45 focus-within:ring-2 focus-within:ring-primary/10">
              <Textarea
                aria-label="Your question or reasoning"
                className="min-h-[46px] max-h-40 resize-y border-0 bg-transparent px-0 py-2 text-[12.5px] shadow-none focus-visible:ring-0"
                placeholder={
                  topic.trim()
                    ? `What do you think about ${topic.trim()}?`
                    : "Share what you understand so far…"
                }
                rows={2}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? "tutor-message-error" : undefined}
                {...register("message")}
              />
              <Button
                type="submit"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-[10px] disabled:opacity-40"
                aria-label="Send prompt"
                disabled={!canSend}
              >
                <ArrowUp aria-hidden="true" className="h-[17px] w-[17px]" />
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
              {errors.message ? (
                <p id="tutor-message-error" className="text-xs text-danger">
                  {errors.message.message}
                </p>
              ) : (
                <p className="text-[10px] text-foreground-muted">
                  {canSend
                    ? "Ready to check. The send button does not call a service yet."
                    : "Write at least 2 characters to enable the send button."}
                </p>
              )}
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[10px] text-foreground-muted">
                  {messageValue.length}/2000
                </span>
                {canSend ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[10px]"
                    onClick={() => {
                      reset({ message: "" });
                      setNotice(null);
                    }}
                  >
                    <RotateCcw aria-hidden="true" className="h-3 w-3" />
                    Clear draft
                  </Button>
                ) : null}
              </div>
            </div>

            {notice ? (
              <div
                role="alert"
                className="mt-2.5 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 text-[11px] leading-relaxed text-warning"
              >
                {notice}
              </div>
            ) : null}
          </form>
        </section>

        {/* Context rail */}
        <aside className="min-w-0 space-y-3">
          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Session context
              </h2>
              <Badge variant="secondary">Local</Badge>
            </div>
            <dl className="divide-y divide-border/70 text-[10.5px]">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2">
                <dt className="text-foreground-muted">Mode</dt>
                <dd className="font-semibold text-foreground">{MODE_LABELS[mode]}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2">
                <dt className="text-foreground-muted">Subject</dt>
                <dd className="truncate text-foreground-secondary">
                  {sourceSubject ? sourceSubject.name : "None"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2">
                <dt className="text-foreground-muted">Source</dt>
                <dd className="flex min-w-0 items-center gap-1.5 truncate text-foreground-secondary">
                  <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-foreground-muted" />
                  <span className="truncate">
                    {sourceDocument ? sourceDocument.original_filename : "Not selected"}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2">
                <dt className="text-foreground-muted">Topic</dt>
                <dd className="truncate text-foreground-secondary">
                  {topic.trim() ? topic.trim() : "Not set"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2">
                <dt className="text-foreground-muted">Guidance style</dt>
                <dd className="text-right text-foreground-secondary">
                  {GUIDANCE_LABEL[preferences.tutorHintStrictness]}
                </dd>
              </div>
            </dl>
            <p className="border-t border-border px-3.5 py-2 text-[10px] leading-relaxed text-foreground-muted">
              Mode, source and topic stay for this browser session. Change the guidance style in
              Profile &amp; Settings.
            </p>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-head px-3.5">
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Learning progression
              </h2>
              <span className="meta">Not started</span>
            </div>
            <ol className="divide-y divide-border/70">
              {modeInfo.stages.map((stage, index) => (
                <li key={stage.title} className="flex gap-2.5 px-3.5 py-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-mono text-[9px] text-foreground-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-foreground">{stage.title}</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-muted">
                      {stage.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="border-t border-border px-3.5 py-2 text-[10px] leading-relaxed text-foreground-muted">
              Stage completion is recorded by the tutor service. No progress is marked until a real
              exchange happens.
            </p>
          </section>

          <section className="panel p-3.5">
            <div className="flex items-center gap-2">
              <Lightbulb aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
              <h2 className="font-heading text-[12.5px] font-bold text-foreground">
                Progressive hints
              </h2>
            </div>
            <div className="mt-2.5 space-y-2">
              <TutorHintBadge hintLevel={1} />
              <TutorHintBadge hintLevel={2} />
              <TutorHintBadge hintLevel={3} />
            </div>
            <p className="mt-3 border-t border-border pt-2.5 text-[10px] leading-relaxed text-foreground-muted">
              Hints unlock one level at a time during a real session, so the answer is not revealed
              too early.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
