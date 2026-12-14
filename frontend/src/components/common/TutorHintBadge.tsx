import { Lightbulb } from "lucide-react";

const HINT_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: "Direct guidance",
  1: "Hint level 1 · Conceptual nudge",
  2: "Hint level 2 · Structural clue",
  3: "Hint level 3 · Guided step",
};

export function TutorHintBadge({ hintLevel }: { hintLevel: 0 | 1 | 2 | 3 }) {
  if (hintLevel === 0) return null;
  return (
    <div className="flex items-start gap-2.5">
      <Lightbulb aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
      <p className="text-[11px] leading-relaxed text-foreground-secondary">
        <span className="font-mono text-[10px] text-foreground-muted">{hintLevel}</span>
        <span className="mx-1.5 text-border-strong" aria-hidden="true">·</span>
        {HINT_LABELS[hintLevel].replace(/^Hint level \d · /, "")}
      </p>
    </div>
  );
}
