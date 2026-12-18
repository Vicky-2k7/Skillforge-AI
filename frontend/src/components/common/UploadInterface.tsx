import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { CheckCircle2, FileUp, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";
import { formatFileSize } from "@/utils/formatters";
import { validateDocumentFile } from "@/utils/fileValidation";

interface UploadInterfaceProps {
  onFileValidated?: (file: File) => void;
  onClear?: () => void;
  disabled?: boolean;
  disabledHint?: string;
  hideSelectedFile?: boolean;
  helperText?: string;
}

export function UploadInterface({
  onFileValidated,
  onClear,
  disabled = false,
  disabledHint,
  hideSelectedFile = false,
  helperText = "Files are checked on this device for type and size before any upload is available.",
}: UploadInterfaceProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const result = validateDocumentFile(file);
    if (!result.valid) {
      setSelectedFile(null);
      setValidationError(result.error);
      return;
    }
    setValidationError(null);
    setSelectedFile(file);
    onFileValidated?.(file);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFile(event.dataTransfer.files?.[0]);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setValidationError(null);
    onClear?.();
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-10 text-center transition-colors duration-150 sm:px-8",
          isDragging
            ? "border-primary/60 bg-primary/5"
            : "border-border bg-canvas/35 hover:border-border-strong hover:bg-canvas/55",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.pptx,.docx"
          onChange={handleInputChange}
          className="hidden"
          aria-label="Select study material file"
        />
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-elevated text-teal">
          <FileUp aria-hidden="true" className="h-5 w-5" />
        </div>
        <p className="font-heading text-sm font-bold text-foreground">
          Drop a PDF, PPTX, or DOCX study file here
        </p>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-foreground-secondary">
          {helperText}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-5"
          onClick={() => inputRef.current?.click()}
        >
          Choose File
        </Button>
      </div>

      {validationError ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/25 bg-danger/5 px-4 py-3 text-xs text-danger"
        >
          {validationError}
        </div>
      ) : null}

      {selectedFile && !hideSelectedFile ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/25 bg-elevated/70 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">{selectedFile.name}</p>
              <p className="font-mono text-[11px] text-foreground-secondary">
                {formatFileSize(selectedFile.size)} · Validated locally
              </p>
            </div>
            <Badge variant="success">Valid</Badge>
          </div>
          <div className="flex items-center gap-2">
            {disabled && disabledHint ? (
              <span className="text-[11px] text-foreground-secondary">{disabledHint}</span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={clearSelectedFile}
              aria-label="Clear selected file"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
