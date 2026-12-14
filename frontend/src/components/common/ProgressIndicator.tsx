import { Progress } from "@/components/ui/progress";
import { cn } from "@/utils/cn";

export function MasteryProgress({
  label,
  score,
  className,
}: {
  label?: string;
  score: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const barColor =
    clamped >= 75 ? "bg-success" : clamped >= 50 ? "bg-warning" : "bg-danger";

  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <div className="flex items-center justify-between text-xs">
          <span className="text-foreground-secondary">{label}</span>
          <span className="font-mono tabular-nums text-foreground">{clamped}%</span>
        </div>
      ) : null}
      <Progress value={clamped} indicatorClassName={barColor} />
    </div>
  );
}

export function PipelineProgress({
  step,
  percent,
  className,
}: {
  step: string;
  percent: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between text-xs">
        <span className="capitalize text-foreground-secondary">{step.replace(/_/g, " ")}</span>
        <span className="font-mono tabular-nums text-teal">{clamped}%</span>
      </div>
      <Progress value={clamped} indicatorClassName="bg-teal" />
    </div>
  );
}
