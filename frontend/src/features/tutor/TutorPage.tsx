import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUp, Bot } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/StateViews";
import { TutorHintBadge } from "@/components/common/TutorHintBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDocuments } from "@/hooks/useWorkspaceStore";
import type { TutorMode } from "@/types/domain";

const promptSchema = z.object({
  message: z.string().trim().min(2, "Enter a question or reasoning step first.").max(2000, "Use 2000 characters or fewer."),
});

type PromptValues = z.infer<typeof promptSchema>;

const MODE_LABELS: Record<TutorMode, string> = {
  socratic: "Socratic",
  concept_check: "Concept check",
  exam_prep: "Exam prep",
};

export function TutorPage() {
  const { data: documents } = useDocuments();
  const [mode, setMode] = useState<TutorMode>("socratic");
  const [notice, setNotice] = useState<string | null>(null);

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

  useEffect(() => {
    setNotice(null);
  }, [mode]);

  const onSendMessage = (values: PromptValues) => {
    setNotice(
      `No message was sent. The tutor service is not configured, so your ${MODE_LABELS[mode].toLowerCase()} prompt was only checked. Your draft is kept.`,
    );
    void values;
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-5 xl:flex-row xl:items-end">
        <div className="max-w-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-primary-soft">Guided practice</p>
          <h2 className="mt-1.5 font-heading text-xl font-bold tracking-tight text-foreground">Think it through, together</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-foreground-secondary">
            Explain your current thinking. The tutor is designed to guide your next step rather than reveal the answer too soon.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">Session style</p>
          <Tabs value={mode} onValueChange={(value) => setMode(value as TutorMode)}>
            <TabsList aria-label="Tutor session style">
              <TabsTrigger value="socratic">Socratic</TabsTrigger>
              <TabsTrigger value="concept_check">Concept check</TabsTrigger>
              <TabsTrigger value="exam_prep">Exam prep</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </section>

      <div className="rounded-xl border border-warning/25 bg-warning/5 px-4 py-3">
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Tutor replies need an AI provider and a backend session. Nothing you type is sent, and no
            sample answer is shown. Prompts are checked on this device only.
          </span>
        </p>
      </div>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(260px,0.72fr)]">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary-soft">
                <Bot aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Tutor conversation</h3>
                <p className="mt-0.5 text-[10px] text-foreground-muted">{MODE_LABELS[mode]} mode</p>
              </div>
            </div>
            <Badge variant="secondary">No session yet</Badge>
          </header>

          <div className="flex min-h-[240px] flex-1 flex-col justify-center px-5 py-6 sm:px-8">
            <EmptyState
              className="border-0 bg-transparent px-2 py-7"
              icon={<Bot className="h-5 w-5" />}
              title="Start with a topic from your materials"
              description="A real guided conversation will appear here when the tutor service is connected. No sample AI replies are shown."
              action={
                documents.length === 0 ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link to="/library">Add study material</Link>
                  </Button>
                ) : (
                  <p className="text-[10px] text-foreground-muted">
                    {documents.length} source document{documents.length === 1 ? "" : "s"} on this device
                  </p>
                )
              }
            />
          </div>

          <form
            onSubmit={handleSubmit(onSendMessage)}
            noValidate
            className="border-t border-border bg-canvas/30 p-4 sm:p-5"
          >
            <div className="flex items-end gap-3 rounded-2xl border border-border bg-canvas/65 p-2.5 pl-4 transition-colors focus-within:border-primary/45 focus-within:ring-2 focus-within:ring-primary/10">
              <Textarea
                aria-label="Your question or reasoning"
                className="min-h-[46px] max-h-40 resize-y border-0 bg-transparent px-0 py-2 shadow-none focus-visible:ring-0"
                placeholder="Share what you understand so far…"
                rows={2}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? "tutor-message-error" : undefined}
                {...register("message")}
              />
              <Button
                type="submit"
                size="icon"
                className="h-10 w-10 shrink-0 rounded-xl disabled:opacity-40"
                aria-label="Send prompt"
                disabled={!canSend}
              >
                <ArrowUp aria-hidden="true" className="h-[18px] w-[18px]" />
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
              {errors.message ? (
                <p id="tutor-message-error" className="text-xs text-danger">{errors.message.message}</p>
              ) : (
                <p className="text-[10px] text-foreground-muted">
                  {canSend
                    ? "Ready to check. The send button does not call a service yet."
                    : "Write at least 2 characters to enable the send button."}
                </p>
              )}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] text-foreground-muted">
                  {messageValue.length}/2000
                </span>
                {canSend ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[10px]"
                    onClick={() => {
                      reset({ message: "" });
                      setNotice(null);
                    }}
                  >
                    Clear draft
                  </Button>
                ) : null}
              </div>
            </div>

            {notice ? (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-warning/25 bg-warning/5 px-3.5 py-2.5 text-[11px] leading-relaxed text-warning"
              >
                {notice}
              </div>
            ) : null}
          </form>
        </div>

        <aside className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">A thoughtful pace</p>
          <h3 className="mt-1.5 font-heading text-[15px] font-bold text-foreground">How tutoring works</h3>
          <ol className="mt-5 space-y-5">
            {[
              { title: "Share your reasoning", detail: "Start with what you think is happening." },
              { title: "Follow the next question", detail: "Work through one idea at a time." },
              { title: "Ask for a hint when needed", detail: "Clues build toward the answer without skipping the thinking." },
            ].map((item, index) => (
              <li key={item.title} className="flex gap-3.5">
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
                  <Bot aria-hidden="true" className="h-4 w-4" />
                  <span className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-surface text-[9px] font-semibold text-foreground-muted">
                    {index + 1}
                  </span>
                </span>
                <div className="pt-0.5">
                  <p className="text-xs font-semibold text-foreground">{item.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-foreground-secondary">{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6 border-t border-border pt-5">
            <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">Progressive guidance</p>
            <div className="space-y-2.5">
              <TutorHintBadge hintLevel={1} />
              <TutorHintBadge hintLevel={2} />
              <TutorHintBadge hintLevel={3} />
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
