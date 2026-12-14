import { cn } from "@/utils/cn";

interface BrandMarkProps {
  className?: string;
  /** Accessible name. Set to null when the mark sits next to the wordmark. */
  label?: string | null;
}

/**
 * SkillForge AI brand mark: two page leaves at different heights.
 * The left leaf is neutral, the right leaf steps up in brand teal, so the
 * silent reading is "study material that keeps moving forward".
 * Geometry is a 32-unit grid; the favicon uses the same coordinates.
 */
export function BrandMark({ className, label = "SkillForge AI" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      role={label ? "img" : "presentation"}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
      className={cn("block h-5 w-5", className)}
    >
      <path
        d="M15 10.6 4.6 8.2v12.4L15 23Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      <path
        d="M17 7.6 27.4 5.2v12.4L17 20Z"
        fill="var(--accent-primary)"
        stroke="var(--accent-primary)"
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
    </svg>
  );
}
