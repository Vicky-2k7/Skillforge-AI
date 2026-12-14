import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToast, type ToastVariant } from "@/hooks/useToast";
import { cn } from "@/utils/cn";

const VARIANT_STYLES: Record<ToastVariant, string> = {
  default: "border-border bg-surface text-foreground",
  success: "border-success/40 bg-surface text-foreground",
  warning: "border-warning/40 bg-surface text-foreground",
  error: "border-danger/40 bg-surface text-foreground",
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  if (variant === "success") return <CheckCircle2 className="h-4 w-4 text-success" />;
  if (variant === "warning" || variant === "error") {
    return (
      <AlertCircle
        className={cn("h-4 w-4", variant === "warning" ? "text-warning" : "text-danger")}
      />
    );
  }
  return <Info className="h-4 w-4 text-teal" />;
}

export function Toaster() {
  const { toasts, dismiss } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:bottom-6 sm:right-6 sm:px-0"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className={cn(
            "flex items-start gap-3 rounded-xl border bg-surface p-3.5 shadow-panel",
            VARIANT_STYLES[item.variant],
          )}
        >
          <div className="mt-0.5 shrink-0">
            <ToastIcon variant={item.variant} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground">{item.title}</p>
            {item.description ? (
              <p className="mt-0.5 text-xs text-foreground-secondary">{item.description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            aria-label="Dismiss notification"
            className="text-foreground-muted transition-colors hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
