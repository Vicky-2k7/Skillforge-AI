import { BarChart3 } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsTrendPoint } from "@/types/domain";

interface AnalyticsChartProps {
  points: AnalyticsTrendPoint[];
  emptyTitle?: string;
  emptyDescription?: string;
}

export function AnalyticsChart({
  points,
  emptyTitle = "No recorded performance data yet",
  emptyDescription = "Accuracy and study duration trends appear automatically once you complete real study sessions and quizzes.",
}: AnalyticsChartProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 py-10 text-center">
        <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
          <BarChart3 aria-hidden="true" className="h-5 w-5" />
        </span>
        <h4 className="font-heading text-sm font-bold text-foreground">{emptyTitle}</h4>
        <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-foreground-secondary">
          {emptyDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="4 6" vertical={false} />
          <XAxis
            dataKey="date"
            stroke="var(--text-muted)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="var(--text-muted)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            domain={[0, 100]}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              borderRadius: "12px",
              fontSize: "11px",
              color: "var(--text-primary)",
              boxShadow: "0 14px 34px rgb(0 0 0 / 0.28)",
            }}
          />
          <Line
            type="monotone"
            dataKey="accuracy_percent"
            name="Accuracy (%)"
            stroke="var(--accent-teal)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "var(--accent-teal)", strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "var(--accent-teal)", stroke: "var(--bg-surface)", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
