import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { QuizQuestion, QuizResponseEvaluated } from "@/types/domain";
import { cn } from "@/utils/cn";

interface QuizQuestionCardProps {
  question: QuizQuestion;
  value: string;
  onChange?: (answer: string) => void;
  evaluation?: QuizResponseEvaluated;
  disabled?: boolean;
}

export function QuizQuestionCard({
  question,
  value,
  onChange,
  evaluation,
  disabled = false,
}: QuizQuestionCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-foreground-muted">{String(question.question_index + 1).padStart(2, "0")}</span>
          <Badge variant="secondary" className="uppercase">
            {question.question_type.replace("_", " ")}
          </Badge>
          <Badge
            variant={
              question.difficulty === "hard"
                ? "danger"
                : question.difficulty === "medium"
                  ? "warning"
                  : "success"
            }
          >
            {question.difficulty}
          </Badge>
        </div>
        {question.source_page_numbers.length > 0 ? (
          <span className="font-mono text-[11px] text-teal">
            Sources: p. {question.source_page_numbers.join(", ")}
          </span>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-3">
        <p className="font-heading text-[15px] font-semibold leading-7 text-foreground">{question.prompt}</p>

        {question.question_type === "mcq" && question.options ? (
          <div className="space-y-2" role="radiogroup" aria-label={`Question ${question.question_index + 1}`}>
            {question.options.map((option) => {
              const selected = value === option.id;
              const isCorrectOption = evaluation?.correct_answer === option.id;
              return (
            <button
                  key={option.id}
                  type="button"
                  disabled={disabled}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange?.(option.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left text-[13px] leading-relaxed transition-[border-color,background-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-60",
                    selected
                      ? "border-primary/55 bg-primary/10 text-foreground"
                      : "border-border bg-canvas/40 text-foreground-secondary hover:border-border-strong hover:bg-elevated hover:text-foreground",
                    evaluation && isCorrectOption && "border-success/55 bg-success/10",
                  )}
                >
                  <span className="font-mono font-semibold text-foreground">{option.id}.</span>
                  <span>{option.text}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <Textarea
            value={value}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder="Write a concise, reasoned answer..."
          />
        )}

        {evaluation ? (
          <div
            className={cn(
              "space-y-1 rounded-md border p-3 text-xs",
              evaluation.is_correct
                ? "border-success/30 bg-success/10"
                : "border-danger/30 bg-danger/10",
            )}
          >
            <p className="font-semibold text-foreground">
              {evaluation.is_correct ? "Correct" : "Needs Review"} · Score:{" "}
              <span className="font-mono">{evaluation.score_awarded}</span>
            </p>
            {evaluation.ai_feedback ? <p className="text-foreground-secondary">{evaluation.ai_feedback}</p> : null}
            {evaluation.explanation ? <p className="text-foreground">{evaluation.explanation}</p> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
