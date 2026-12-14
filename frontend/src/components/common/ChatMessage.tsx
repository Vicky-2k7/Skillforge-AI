import { Bot, CheckCircle2, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TutorHintBadge } from "@/components/common/TutorHintBadge";
import type { SourceCitation, TutorMessage } from "@/types/domain";
import { cn } from "@/utils/cn";

interface ChatMessageProps {
  message: TutorMessage;
  onCitationClick?: (citation: SourceCitation) => void;
}

export function ChatMessage({ message, onCitationClick }: ChatMessageProps) {
  const isStudent = message.role === "student";

  return (
    <div className={cn("flex gap-3", isStudent ? "justify-end" : "justify-start")}>
      {!isStudent ? (
        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-soft">
          <Bot className="h-4 w-4" />
        </div>
      ) : null}

      <div
        className={cn(
          "max-w-[86%] space-y-2.5 rounded-2xl border px-4 py-3.5 text-sm leading-relaxed sm:max-w-[78%] sm:px-5",
          isStudent
            ? "border-primary/25 bg-primary/10 text-foreground"
            : "border-border bg-surface text-foreground",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-foreground-muted">
            {isStudent ? "You" : "Tutor"}
          </span>
          <TutorHintBadge hintLevel={message.hint_level} />
          {message.understanding_verified ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Understanding Verified
            </Badge>
          ) : null}
          {message.detected_misconception ? (
            <Badge variant="warning">Misconception: {message.detected_misconception}</Badge>
          ) : null}
        </div>

        <p className="whitespace-pre-wrap text-[13px] leading-6 text-foreground sm:text-sm">{message.content}</p>

        {message.source_citations.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {message.source_citations.map((citation) => (
              <button
                key={citation.chunk_id}
                type="button"
                onClick={() => onCitationClick?.(citation)}
                className="rounded border border-teal/30 bg-teal/10 px-2 py-0.5 font-mono text-[11px] text-teal-soft transition-colors hover:bg-teal/20"
              >
                p. {citation.page_number}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {isStudent ? (
        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-foreground-secondary">
          <User className="h-4 w-4" />
        </div>
      ) : null}
    </div>
  );
}
