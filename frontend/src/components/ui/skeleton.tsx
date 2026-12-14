import type * as React from "react";
import { cn } from "@/utils/cn";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-xl border border-border/50 bg-elevated/75 motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
