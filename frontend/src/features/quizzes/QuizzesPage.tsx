import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Brain, FileQuestion, ListChecks, Trash2 } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useDeleteQuizDraft,
  usePreferences,
  useQuizDrafts,
  useSaveQuizDraft,
  useSubjects,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { QuizDifficulty } from "@/types/domain";
import { formatShortDate } from "@/utils/formatters";

const quizConfigSchema = z.object({
  difficulty: z.enum(["adaptive", "easy", "medium", "hard"]),
  quizType: z.enum(["mixed", "mcq", "short_answer"]),
  subjectId: z.string(),
  questionCount: z
    .number()
    .int("Must be a whole number.")
    .min(1, "Choose at least 1 question.")
    .max(50, "Maximum 50 questions per quiz."),
  includeSourceRefs: z.boolean(),
  showExplanations: z.boolean(),
});

type QuizConfigValues = z.infer<typeof quizConfigSchema>;

const QUIZ_TYPE_LABEL = {
  mixed: "Mixed",
  mcq: "Multiple choice",
  short_answer: "Short answer",
} as const;

const DIFFICULTY_LABEL: Record<QuizDifficulty, string> = {
  adaptive: "Adaptive",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

const NATIVE_SELECT_CLASS =
  "h-9 w-full rounded-[10px] border border-border bg-canvas/70 px-3 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

export function QuizzesPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const { data: drafts } = useQuizDrafts();
  const { data: subjects } = useSubjects();
  const saveDraft = useSaveQuizDraft();
  const deleteDraft = useDeleteQuizDraft();
  const [draftToDelete, setDraftToDelete] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<QuizConfigValues>({
    resolver: zodResolver(quizConfigSchema),
    defaultValues: {
      difficulty: preferences.preferredQuizDifficulty as QuizDifficulty,
      quizType: "mixed",
      subjectId: "",
      questionCount: 10,
      includeSourceRefs: true,
      showExplanations: true,
    },
  });

  const watched = watch();

  const onSaveSetup = (values: QuizConfigValues) => {
    saveDraft.mutate(
      {
        difficulty: values.difficulty,
        quiz_type: values.quizType,
        question_count: values.questionCount,
        subject_id: values.subjectId || null,
        include_source_refs: values.includeSourceRefs,
        show_explanations: values.showExplanations,
      },
      {
        onSuccess: () => {
          toast({
            variant: "success",
            title: "Quiz setup saved on this device",
            description: `${values.questionCount} ${QUIZ_TYPE_LABEL[values.quizType].toLowerCase()} questions (${DIFFICULTY_LABEL[values.difficulty]}). This is a saved setup, not a generated quiz.`,
          });
        },
        onError: (error) => {
          toast({
            variant: "error",
            title: "Quiz setup was not saved",
            description: error instanceof Error ? error.message : "Unknown local storage error.",
          });
        },
      },
    );
  };

  const scopeLabel = (subjectId: string | null | undefined) => {
    if (!subjectId) return "All subjects";
    const subject = subjects.find((item) => item.id === subjectId);
    return subject ? subject.name : "Removed subject";
  };

  const draftScope = scopeLabel(watched.subjectId);

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">Assessment workspace</p>
          <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
            Adaptive quizzes
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Configure an assessment and save the setup locally. Question generation, grading and
            scores need the quiz service and an AI provider.
          </p>
        </div>
        <Badge variant="warning" className="w-fit shrink-0">
          No quiz engine connected
        </Badge>
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        {/* Configurator */}
        <aside className="panel h-fit overflow-hidden">
          <div className="panel-head px-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary-soft">
                <ListChecks aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              <div>
                <h3 className="font-heading text-[13px] font-bold text-foreground">Build a quiz</h3>
                <p className="text-[10px] text-foreground-muted">Saved locally · not generated</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSaveSetup)} noValidate className="space-y-3.5 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="quiz-subject">Subject scope</Label>
              <select id="quiz-subject" className={NATIVE_SELECT_CLASS} {...register("subjectId")}>
                <option value="">All subjects</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
              <p className="text-[10.5px] leading-relaxed text-foreground-muted">
                Topic selection inside a subject needs extracted topics from document processing.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quiz-difficulty">Difficulty</Label>
              <Controller
                control={control}
                name="difficulty"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="quiz-difficulty">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="adaptive">Adaptive</SelectItem>
                      <SelectItem value="easy">Easy</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="hard">Hard</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-[10.5px] leading-relaxed text-foreground-muted">
                Adaptive difficulty will use topic mastery once assessments are connected.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quiz-type">Question format</Label>
              <Controller
                control={control}
                name="quizType"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="quiz-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mixed">Mixed</SelectItem>
                      <SelectItem value="mcq">Multiple choice</SelectItem>
                      <SelectItem value="short_answer">Short answer</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quiz-count">Number of questions</Label>
              <Input
                id="quiz-count"
                type="number"
                min={1}
                max={50}
                aria-invalid={Boolean(errors.questionCount)}
                aria-describedby={errors.questionCount ? "quiz-count-error" : undefined}
                {...register("questionCount", { valueAsNumber: true })}
              />
              {errors.questionCount ? (
                <p id="quiz-count-error" className="text-xs text-danger">
                  {errors.questionCount.message}
                </p>
              ) : (
                <p className="text-[10.5px] text-foreground-muted">Choose between 1 and 50 questions.</p>
              )}
            </div>

            <fieldset className="space-y-2 border-t border-border pt-3">
              <legend className="eyebrow mb-1">Quiz settings</legend>
              <label className="flex items-start gap-2 text-[11.5px] text-foreground-secondary">
                <input
                  type="checkbox"
                  className="mt-0.5 h-3.5 w-3.5 accent-[#2dd4bf]"
                  {...register("includeSourceRefs")}
                />
                Keep source page references on each question
              </label>
              <label className="flex items-start gap-2 text-[11.5px] text-foreground-secondary">
                <input
                  type="checkbox"
                  className="mt-0.5 h-3.5 w-3.5 accent-[#2dd4bf]"
                  {...register("showExplanations")}
                />
                Show explanations after submission
              </label>
            </fieldset>

            <div className="rounded-lg border border-border bg-canvas/40 px-3 py-2 text-[10.5px] leading-relaxed text-foreground-secondary">
              <span className="font-semibold text-foreground">Planned setup:</span>{" "}
              {watched.questionCount || 0} {QUIZ_TYPE_LABEL[watched.quizType].toLowerCase()} question
              {Number(watched.questionCount) === 1 ? "" : "s"} · {DIFFICULTY_LABEL[watched.difficulty]} ·{" "}
              {draftScope}
              {watched.includeSourceRefs ? " · source refs" : " · no source refs"}
              {watched.showExplanations ? " · explanations" : " · no explanations"}
            </div>

            <Button type="submit" className="w-full">
              Save quiz setup
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Button>
            <p className="text-[10px] leading-relaxed text-foreground-muted">
              Saving stores this configuration in this browser. It does not create questions or
              start an attempt.
            </p>
          </form>
        </aside>

        {/* Workspace */}
        <div className="min-w-0 space-y-4">
          <section className="panel overflow-hidden">
            <div className="panel-head px-4">
              <div>
                <p className="eyebrow">Saved setups</p>
                <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                  Quiz configurations
                </h3>
              </div>
              <span className="meta normal-case tracking-normal">
                {drafts.length === 0 ? "None saved" : `${drafts.length} saved on this device`}
              </span>
            </div>

            {drafts.length === 0 ? (
              <EmptyState
                className="min-h-0 border-0 bg-transparent px-4 py-8"
                icon={<FileQuestion className="h-4 w-4" />}
                title="No quiz setups saved yet"
                description="Use the builder to save a configuration. Questions, answers and scores appear only after the quiz engine grades real attempts."
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {drafts.map((draft) => (
                  <li
                    key={draft.id}
                    className="flex flex-col justify-between gap-2.5 px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[12.5px] font-semibold text-foreground">
                          {draft.question_count} {QUIZ_TYPE_LABEL[draft.quiz_type].toLowerCase()}{" "}
                          question{draft.question_count === 1 ? "" : "s"}
                        </p>
                        <Badge variant="secondary" className="capitalize">
                          {draft.difficulty}
                        </Badge>
                        <Badge variant="warning">Not generated</Badge>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-foreground-secondary">
                        <span>{scopeLabel(draft.subject_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(draft.created_at)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {draft.include_source_refs ? "Source refs on" : "No source refs"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {draft.show_explanations ? "Explanations on" : "No explanations"}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled
                        title="Question generation needs the Phase 7 AI quiz service."
                      >
                        Generate questions
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Delete quiz setup with ${draft.question_count} questions`}
                        onClick={() => setDraftToDelete(draft.id)}
                      >
                        <Trash2
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-foreground-secondary"
                        />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <footer className="border-t border-border px-4 py-2.5 text-[10px] text-foreground-muted">
              Saved on this device only · nothing is sent anywhere.
            </footer>
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="panel overflow-hidden">
              <div className="panel-head px-4">
                <div>
                  <p className="eyebrow">Generated quizzes &amp; attempts</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    Attempt history
                  </h3>
                </div>
                <Badge variant="secondary">0 attempts</Badge>
              </div>
              <div className="flex flex-col items-center px-4 py-7 text-center">
                <Brain aria-hidden="true" className="h-4 w-4 text-teal" />
                <p className="mt-2 text-[12px] font-semibold text-foreground">
                  No generated quiz yet
                </p>
                <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-foreground-secondary">
                  A saved setup is not a quiz. Questions, answers, scores and mastery appear here
                  only after the quiz engine is connected.
                </p>
              </div>
            </div>

            <div className="panel overflow-hidden">
              <div className="panel-head px-4">
                <div>
                  <p className="eyebrow">Designed for understanding</p>
                  <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                    How assessment will work
                  </h3>
                </div>
              </div>
              <ol className="divide-y divide-border/70">
                {[
                  {
                    title: "Grounded questions",
                    detail: "Questions come from your processed study material, not from memory.",
                  },
                  {
                    title: "Clear answers and feedback",
                    detail: "MCQs grade at once; short answers use a rubric and show sources.",
                  },
                  {
                    title: "One attempt at a time",
                    detail: "Submitting is atomic, so attempt scores are never half-recorded.",
                  },
                ].map((step, index) => (
                  <li key={step.title} className="flex gap-2.5 px-4 py-2.5">
                    <span className="mt-0.5 font-mono text-[10px] text-foreground-muted">
                      0{index + 1}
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
              <div className="border-t border-border px-4 py-2.5">
                <Link to="/library" className="link-quiet">
                  Browse study materials <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(draftToDelete)}
        onOpenChange={(open) => setDraftToDelete(open ? draftToDelete : null)}
        title="Delete this quiz setup?"
        description="The saved setup is removed from this browser. No questions were generated from it."
        confirmLabel="Delete setup"
        onConfirm={() => {
          if (draftToDelete) {
            deleteDraft.mutate(draftToDelete);
            toast({ variant: "success", title: "Quiz setup deleted" });
          }
          setDraftToDelete(null);
        }}
      />
    </div>
  );
}
