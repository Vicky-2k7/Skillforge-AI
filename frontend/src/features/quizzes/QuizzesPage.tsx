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
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { QuizDifficulty } from "@/types/domain";
import { useState } from "react";

const quizConfigSchema = z.object({
  difficulty: z.enum(["adaptive", "easy", "medium", "hard"]),
  quizType: z.enum(["mixed", "mcq", "short_answer"]),
  questionCount: z.coerce
    .number()
    .int("Must be a whole number.")
    .min(1, "Choose at least 1 question.")
    .max(50, "Maximum 50 questions per quiz."),
});

type QuizConfigValues = z.infer<typeof quizConfigSchema>;

const QUIZ_TYPE_LABEL = {
  mixed: "Mixed",
  mcq: "Multiple choice",
  short_answer: "Short answer",
} as const;

export function QuizzesPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const { data: drafts } = useQuizDrafts();
  const saveDraft = useSaveQuizDraft();
  const deleteDraft = useDeleteQuizDraft();
  const [draftToDelete, setDraftToDelete] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<QuizConfigValues>({
    resolver: zodResolver(quizConfigSchema),
    defaultValues: {
      difficulty: preferences.preferredQuizDifficulty as QuizDifficulty,
      quizType: "mixed",
      questionCount: 10,
    },
  });

  const onGenerate = (values: QuizConfigValues) => {
    saveDraft.mutate(
      {
        difficulty: values.difficulty,
        quiz_type: values.quizType,
        question_count: values.questionCount,
      },
      {
        onSuccess: () => {
          toast({
            variant: "success",
            title: "Quiz setup saved on this device",
            description: `${values.questionCount} ${QUIZ_TYPE_LABEL[values.quizType].toLowerCase()} questions (${values.difficulty}). Question generation still needs the AI service.`,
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

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(290px,0.78fr)_minmax(0,1.5fr)]">
      <aside className="h-fit rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary-soft">
            <ListChecks aria-hidden="true" className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-soft">
              Practice setup
            </p>
            <h2 className="mt-1 font-heading text-[16px] font-bold text-foreground">Build a quiz</h2>
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-foreground-secondary">
          Set the shape of a future assessment. Your choices are checked and saved on this device.
          Question generation needs the AI service.
        </p>

        <form onSubmit={handleSubmit(onGenerate)} noValidate className="mt-6 space-y-4">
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
            <p className="text-[11px] leading-relaxed text-foreground-muted">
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
              {...register("questionCount")}
            />
            {errors.questionCount ? (
              <p id="quiz-count-error" className="text-xs text-danger">{errors.questionCount.message}</p>
            ) : (
              <p className="text-[11px] text-foreground-muted">Choose between 1 and 50 questions.</p>
            )}
          </div>

          <Button type="submit" className="w-full">
            Save quiz setup
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </form>
      </aside>

      <div className="min-w-0 xl:pt-2">
        <section className="border-b border-border pb-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">
            Assessment workspace
          </p>
          <h2 className="mt-1 font-heading text-[17px] font-bold text-foreground">Quizzes & attempts</h2>
        </section>

        <section aria-label="Saved quiz setups" className="py-2">
          {drafts.length === 0 ? (
            <EmptyState
              className="min-h-0 border-0 bg-transparent px-3 py-9"
              icon={<FileQuestion className="h-5 w-5" />}
              title="Your attempts will appear here"
              description="No quiz setups are saved yet. The quiz engine will create source-grounded questions and evaluated feedback once it is connected."
            />
          ) : (
            <ul className="space-y-2 py-3">
              {drafts.map((draft) => (
                <li
                  key={draft.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12px] font-semibold text-foreground">
                        {draft.question_count} {QUIZ_TYPE_LABEL[draft.quiz_type].toLowerCase()} questions
                      </p>
                      <Badge variant="secondary" className="capitalize">{draft.difficulty}</Badge>
                      <Badge variant="warning">Not generated</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-foreground-secondary">
                      Saved on this device · no questions generated
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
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
                      className="h-8 w-8"
                      aria-label={`Delete quiz setup with ${draft.question_count} questions`}
                      onClick={() => setDraftToDelete(draft.id)}
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-secondary" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-t border-border pt-5">
          <div className="flex items-center gap-2">
            <Brain aria-hidden="true" className="h-4 w-4 text-teal" />
            <h3 className="font-heading text-[13px] font-bold text-foreground">Designed for understanding</h3>
          </div>
          <ol className="mt-4 grid gap-4 sm:grid-cols-3">
            <li className="border-l-2 border-border pl-3.5">
              <p className="text-[11px] font-semibold text-foreground">Choose a source</p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">Questions will be grounded in your study material.</p>
            </li>
            <li className="border-l-2 border-border pl-3.5">
              <p className="text-[11px] font-semibold text-foreground">Set your scope</p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">Select a format and a useful level of challenge.</p>
            </li>
            <li className="border-l-2 border-border pl-3.5">
              <p className="text-[11px] font-semibold text-foreground">Review your reasoning</p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">Evaluation and feedback arrive with the quiz engine.</p>
            </li>
          </ol>
          <Button asChild variant="ghost" size="sm" className="mt-4 px-0">
            <Link to="/library">Browse study materials <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
          </Button>
        </section>

        <p className="border-t border-border pt-4 text-[10px] leading-relaxed text-foreground-muted">
          Quiz generation and evaluation are not connected yet. Saved setups stay in this browser and
          are not sent anywhere.
        </p>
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
