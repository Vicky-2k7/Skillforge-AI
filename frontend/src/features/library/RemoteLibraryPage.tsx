import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock3,
  Eye,
  FileStack,
  FileText,
  FolderKanban,
  FolderPlus,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Link } from "react-router-dom";
import { queryKeys } from "@/app/queryKeys";
import { UploadInterface } from "@/components/common/UploadInterface";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/useToast";
import {
  createSubject,
  deleteDocument,
  deleteSubject,
  getDocumentStatus,
  listDocuments,
  listSubjects,
  reprocessDocument,
  updateSubject,
  uploadDocument,
  type SubjectInput,
} from "@/services/backendApi";
import { ApiClientError } from "@/services/apiClient";
import type { DocumentItem, ProcessingStatus, SubjectSummary } from "@/types/domain";
import { formatFileSize, formatShortDate } from "@/utils/formatters";
import { cn } from "@/utils/cn";

// PDF.js is loaded only when the user opens a preview.
const PdfPreviewDialog = lazy(() =>
  import("@/components/common/PdfPreviewDialog").then((module) => ({
    default: module.PdfPreviewDialog,
  })),
);

const FILE_TYPE_LABEL: Record<DocumentItem["file_type"], string> = {
  pdf: "PDF",
  pptx: "PPTX",
  docx: "DOCX",
};

const STATUS_BADGE: Record<
  ProcessingStatus,
  { label: string; variant: "warning" | "cyan" | "success" | "danger" }
> = {
  pending: { label: "Queued", variant: "warning" },
  processing: { label: "Processing", variant: "cyan" },
  completed: { label: "Ready", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
};

type StatusFilter = "all" | ProcessingStatus;
type SortBy = "newest" | "name" | "size";

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError || error instanceof Error) return error.message;
  return "The request failed. Try again.";
}

function stepLabel(step: string): string {
  return step.replace(/_/g, " ").replace(/^\w/, (char) => char.toUpperCase());
}

/* ------------------------------------------------------------------ document row */

function RemoteDocumentRow({
  document,
  subjectName,
  selected,
  onSelect,
  onPreview,
  onDelete,
}: {
  document: DocumentItem;
  subjectName: string;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const active =
    document.processing_status === "pending" || document.processing_status === "processing";
  const lastStatus = useRef<ProcessingStatus | undefined>(undefined);
  const statusQuery = useQuery({
    queryKey: queryKeys.documents.status(document.id),
    queryFn: () => getDocumentStatus(document.id),
    enabled: active,
    refetchInterval: active ? 2500 : false,
    staleTime: 0,
    retry: 1,
  });

  useEffect(() => {
    const current = statusQuery.data;
    if (!current) return;
    if (lastStatus.current !== current.processing_status) {
      lastStatus.current = current.processing_status;
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.subjects.all });
    }
  }, [statusQuery.data, queryClient]);

  const retryMutation = useMutation({
    mutationFn: () => reprocessDocument(document.id),
    onSuccess: () => {
      lastStatus.current = undefined;
      queryClient.removeQueries({ queryKey: queryKeys.documents.status(document.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      toast({
        variant: "success",
        title: "Processing queued again",
        description: `${document.original_filename} is waiting for the worker.`,
      });
    },
    onError: (error) => {
      toast({ variant: "error", title: "Retry failed", description: errorMessage(error) });
    },
  });

  const statusInfo = STATUS_BADGE[document.processing_status];
  const liveStatus = statusQuery.data;
  const percent = active && liveStatus ? Math.max(0, Math.min(100, liveStatus.progress_percent)) : 0;
  const canPreview = document.processing_status === "completed" && document.file_type === "pdf";

  return (
    <li
      className={cn(
        "flex flex-col gap-2.5 px-4 py-3.5 transition-colors",
        selected ? "bg-primary/[0.045]" : "hover:bg-elevated/30",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`Inspect ${document.original_filename}`}
        >
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated font-mono text-[8.5px] font-semibold uppercase text-teal">
            {FILE_TYPE_LABEL[document.file_type]}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-[12.5px] font-semibold text-foreground">
                {document.original_filename}
              </span>
              <Badge variant={statusInfo.variant} className="px-1.5 py-0.5 text-[9px]">
                {statusInfo.label}
              </Badge>
              {document.ocr_used ? (
                <Badge variant="secondary" className="px-1.5 py-0.5 text-[9px]">
                  OCR
                </Badge>
              ) : null}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-foreground-secondary">
              <span className="font-mono">{formatFileSize(document.file_size_bytes)}</span>
              <span aria-hidden="true">·</span>
              <span>{subjectName}</span>
              <span aria-hidden="true">·</span>
              <span>Uploaded {formatShortDate(document.created_at)}</span>
              {document.page_count ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{document.page_count} pages</span>
                </>
              ) : null}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-12 sm:pl-0">
          {canPreview ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-[11px]"
              onClick={onPreview}
              aria-label={`Preview ${document.original_filename}`}
            >
              <Eye aria-hidden="true" className="h-3 w-3" />
              Preview
            </Button>
          ) : null}
          {document.processing_status === "completed" ? (
            <Button asChild variant="secondary" size="sm" className="h-7 px-2.5 text-[11px]">
              <Link
                to={`/studio?doc=${document.id}`}
                aria-label={`Open ${document.original_filename} in Learning Studio`}
              >
                <BookOpen aria-hidden="true" className="h-3 w-3" />
                Open
              </Link>
            </Button>
          ) : null}
          {document.processing_status === "failed" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-[11px]"
              onClick={() => retryMutation.mutate()}
              disabled={retryMutation.isPending}
            >
              <RefreshCw
                aria-hidden="true"
                className={cn("h-3 w-3", retryMutation.isPending && "animate-spin")}
              />
              {retryMutation.isPending ? "Queueing…" : "Retry"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label={`Delete ${document.original_filename}`}
            onClick={onDelete}
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-secondary" />
          </Button>
        </div>
      </div>

      {active ? (
        <div className="pl-12 sm:pl-12">
          {statusQuery.isError ? (
            <p className="text-[11px] text-danger">
              Status check failed: {errorMessage(statusQuery.error)} Retrying automatically.
            </p>
          ) : liveStatus ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-foreground-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin text-teal" />
                  {document.processing_status === "pending" && liveStatus.current_step === "queued"
                    ? "Waiting for the document worker"
                    : stepLabel(liveStatus.current_step)}
                </span>
                <span className="font-mono tabular-nums">{percent}%</span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-elevated"
                role="progressbar"
                aria-label="Processing progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500"
                  style={{ width: `${percent}%` }}
                />
              </div>
              {liveStatus.attempt_count > 1 ? (
                <p className="text-[10px] text-foreground-muted">
                  Attempt {liveStatus.attempt_count}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="inline-flex items-center gap-1.5 text-[10.5px] text-foreground-muted">
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
              Checking processing status…
            </p>
          )}
        </div>
      ) : null}

      {document.processing_status === "failed" && document.error_message ? (
        <p className="ml-12 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-[11px] leading-relaxed text-danger">
          {document.error_message}
        </p>
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ page */

interface SubjectFormState {
  name: string;
  description: string;
  colorHex: string;
}

const EMPTY_SUBJECT_FORM: SubjectFormState = {
  name: "",
  description: "",
  colorHex: "#2DD4BF",
};

export function RemoteLibraryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const subjectsQuery = useQuery({ queryKey: queryKeys.subjects.all, queryFn: listSubjects });
  const documentsQuery = useQuery({
    queryKey: queryKeys.documents.all(),
    queryFn: () => listDocuments(),
  });
  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);

  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [selectedDocumentId, setSelectedDocumentId] = useState("");

  const [uploadSubjectId, setUploadSubjectId] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNonce, setUploadNonce] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectSummary | null>(null);
  const [subjectForm, setSubjectForm] = useState<SubjectFormState>(EMPTY_SUBJECT_FORM);
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);
  const [subjectToDelete, setSubjectToDelete] = useState<string | null>(null);
  const [documentToDelete, setDocumentToDelete] = useState<string | null>(null);
  const [previewDocument, setPreviewDocument] = useState<DocumentItem | null>(null);

  useEffect(() => {
    if (subjects.length === 0) {
      setUploadSubjectId("");
      return;
    }
    if (!uploadSubjectId || !subjects.some((subject) => subject.id === uploadSubjectId)) {
      setUploadSubjectId(subjects[0].id);
    }
  }, [subjects, uploadSubjectId]);

  const subjectNameById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects],
  );

  const filteredDocuments = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = documents.filter((document) => {
      if (subjectFilter === "none" && document.subject_id) return false;
      if (subjectFilter !== "all" && subjectFilter !== "none" && document.subject_id !== subjectFilter) {
        return false;
      }
      if (statusFilter !== "all" && document.processing_status !== statusFilter) return false;
      if (
        needle &&
        !document.original_filename.toLowerCase().includes(needle) &&
        !document.title.toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.original_filename.localeCompare(b.original_filename);
      if (sortBy === "size") return b.file_size_bytes - a.file_size_bytes;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [documents, subjectFilter, statusFilter, search, sortBy]);

  const inspectorDocument = documents.find((document) => document.id === selectedDocumentId) ?? null;

  /* ---------------------------------------------------------------- mutations */

  const uploadMutation = useMutation({
    mutationFn: uploadDocument,
    onSuccess: (data, variables) => {
      setPendingFile(null);
      setUploadTitle("");
      setUploadError(null);
      setUploadNonce((value) => value + 1);
      setSelectedDocumentId(data.document.id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.subjects.all });
      toast({
        variant: "success",
        title: "File uploaded to private storage",
        description: `${variables.file.name} is queued. Its status updates automatically while the worker processes it.`,
      });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setUploadError(message);
      toast({ variant: "error", title: "Upload failed", description: message });
    },
  });

  const subjectMutation = useMutation({
    mutationFn: async (input: { id?: string; payload: SubjectInput }) => {
      if (input.id) return updateSubject(input.id, input.payload);
      return createSubject(input.payload);
    },
    onSuccess: (subject, input) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.subjects.all });
      setDialogOpen(false);
      setEditingSubject(null);
      setSubjectForm(EMPTY_SUBJECT_FORM);
      setSubjectFormError(null);
      if (!input.id) setUploadSubjectId(subject.id);
      toast({
        variant: "success",
        title: input.id ? "Subject updated" : "Subject created",
      });
    },
    onError: (error) => {
      setSubjectFormError(errorMessage(error));
    },
  });

  const deleteSubjectMutation = useMutation({
    mutationFn: deleteSubject,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.subjects.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      toast({
        variant: "success",
        title: "Subject deleted",
        description: "Its documents and stored files were removed from your account.",
      });
    },
    onError: (error) => {
      toast({ variant: "error", title: "Could not delete subject", description: errorMessage(error) });
    },
  });

  const deleteDocumentMutation = useMutation({
    mutationFn: deleteDocument,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.subjects.all });
      toast({ variant: "success", title: "Document deleted from storage" });
    },
    onError: (error) => {
      toast({ variant: "error", title: "Could not delete document", description: errorMessage(error) });
    },
  });

  /* ---------------------------------------------------------------- handlers */

  const openCreateDialog = () => {
    setEditingSubject(null);
    setSubjectForm(EMPTY_SUBJECT_FORM);
    setSubjectFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (subject: SubjectSummary) => {
    setEditingSubject(subject);
    setSubjectForm({
      name: subject.name,
      description: subject.description ?? "",
      colorHex: subject.color_hex,
    });
    setSubjectFormError(null);
    setDialogOpen(true);
  };

  const submitSubject = (event: React.FormEvent) => {
    event.preventDefault();
    const name = subjectForm.name.trim();
    if (name.length < 1) {
      setSubjectFormError("Enter a subject name.");
      return;
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(subjectForm.colorHex.trim())) {
      setSubjectFormError("Use a 6-digit hex color like #2DD4BF.");
      return;
    }
    subjectMutation.mutate({
      id: editingSubject?.id,
      payload: {
        name,
        description: subjectForm.description.trim() || null,
        color_hex: subjectForm.colorHex.trim(),
      },
    });
  };

  const clearFilters = () => {
    setSearch("");
    setSubjectFilter("all");
    setStatusFilter("all");
  };

  const filtersActive = search.trim() !== "" || subjectFilter !== "all" || statusFilter !== "all";
  const subjectName = subjectToDelete ? subjectNameById.get(subjectToDelete) ?? "this subject" : "";
  const documentToDeleteItem = documents.find((document) => document.id === documentToDelete);
  const listError = documentsQuery.error ?? subjectsQuery.error;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Study library</p>
          <h2 className="mt-1 font-heading text-2xl font-bold tracking-[-0.03em] text-foreground">
            My Library
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-foreground-secondary">
            Upload course files to private Supabase Storage. The backend worker extracts the content
            and your workspace shows the real processing status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={openCreateDialog}>
            <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
            New subject
          </Button>
          <Button asChild size="sm">
            <Link to="/studio">
              <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
              Open Learning Studio
            </Link>
          </Button>
        </div>
      </section>

      {listError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/5 px-4 py-3 text-xs text-danger"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            Could not load your library: {errorMessage(listError)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void subjectsQuery.refetch();
              void documentsQuery.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}

      <div className="grid min-w-0 gap-4 xl:grid-cols-[224px_minmax(0,1fr)_312px]">
        {/* Subject rail */}
        <aside className="panel flex h-fit min-w-0 flex-col overflow-hidden">
          <div className="panel-head px-3.5">
            <div className="flex items-center gap-2">
              <FolderKanban aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
              <h3 className="font-heading text-[12.5px] font-bold text-foreground">Subjects</h3>
            </div>
            <span className="meta normal-case tracking-normal">
              {subjectsQuery.isLoading
                ? "Loading…"
                : subjects.length === 0
                  ? "No subjects yet"
                  : `${subjects.length} saved`}
            </span>
          </div>

          {subjectsQuery.isLoading ? (
            <p className="px-3.5 py-5 text-[11px] text-foreground-muted">Loading subjects…</p>
          ) : subjects.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-3.5 py-6 text-center">
              <FolderKanban aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
              <p className="text-xs font-semibold text-foreground">Start with a subject</p>
              <p className="text-[10.5px] leading-relaxed text-foreground-secondary">
                Create a subject before you upload a file.
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={openCreateDialog}>
                <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
                New subject
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {subjects.map((subject) => {
                const isSelected = subjectFilter === subject.id;
                return (
                  <li
                    key={subject.id}
                    className={cn(
                      "group flex items-start gap-2 px-3.5 py-2.5 transition-colors",
                      isSelected ? "bg-primary/5" : "hover:bg-elevated/40",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: subject.color_hex }}
                    />
                    <button
                      type="button"
                      onClick={() => setSubjectFilter(isSelected ? "all" : subject.id)}
                      className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-pressed={isSelected}
                      title={`Filter documents by ${subject.name}`}
                    >
                      <p className="truncate text-[12px] font-semibold text-foreground">
                        {subject.name}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-foreground-muted">
                        {subject.document_count} document{subject.document_count === 1 ? "" : "s"}
                        {subject.description ? ` · ${subject.description}` : ""}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        aria-label={`Edit subject ${subject.name}`}
                        onClick={() => openEditDialog(subject)}
                      >
                        <Pencil aria-hidden="true" className="h-3 w-3 text-foreground-secondary" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        aria-label={`Delete subject ${subject.name}`}
                        onClick={() => setSubjectToDelete(subject.id)}
                      >
                        <Trash2 aria-hidden="true" className="h-3 w-3 text-foreground-secondary" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="border-t border-border px-3.5 py-2.5 text-[10px] leading-relaxed text-foreground-muted">
            Subjects belong to your account and sync across devices.
          </p>
        </aside>

        {/* Documents */}
        <section className="panel min-w-0 overflow-hidden">
          <div className="panel-head px-4">
            <div className="min-w-0">
              <p className="eyebrow">Document manager</p>
              <h3 className="mt-0.5 font-heading text-[13px] font-bold text-foreground">
                Documents
              </h3>
            </div>
            <span className="meta normal-case tracking-normal">
              {documentsQuery.isLoading
                ? "Loading…"
                : documents.length === 0
                  ? "Nothing uploaded yet"
                  : `${documents.length} in your account`}
            </span>
          </div>

          <div className="flex flex-col gap-2 border-b border-border bg-canvas/30 px-4 py-2.5 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground-muted"
              />
              <Input
                aria-label="Search documents"
                placeholder="Search by file name…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-8 bg-canvas/70 pl-8 text-[11.5px]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="sr-only" htmlFor="remote-doc-subject-filter">
                Filter by subject
              </label>
              <select
                id="remote-doc-subject-filter"
                value={subjectFilter}
                onChange={(event) => setSubjectFilter(event.target.value)}
                className="h-8 rounded-lg border border-border bg-canvas/70 px-2 text-[11px] text-foreground-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="all">All subjects</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="remote-doc-status-filter">
                Filter by processing status
              </label>
              <select
                id="remote-doc-status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                className="h-8 rounded-lg border border-border bg-canvas/70 px-2 text-[11px] text-foreground-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="all">All statuses</option>
                <option value="pending">Queued</option>
                <option value="processing">Processing</option>
                <option value="completed">Ready</option>
                <option value="failed">Failed</option>
              </select>
              <label className="sr-only" htmlFor="remote-doc-sort">
                Sort documents
              </label>
              <select
                id="remote-doc-sort"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as SortBy)}
                className="h-8 rounded-lg border border-border bg-canvas/70 px-2 text-[11px] text-foreground-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="newest">Newest first</option>
                <option value="name">Name A–Z</option>
                <option value="size">Largest first</option>
              </select>
              {filtersActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-[11px]"
                  onClick={clearFilters}
                >
                  <RotateCcw aria-hidden="true" className="h-3 w-3" />
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          {documentsQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-10 text-xs text-foreground-secondary">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-teal" />
              Loading documents…
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-5 py-9 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
                <FileStack aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold text-foreground">No documents yet</p>
                <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-foreground-secondary">
                  {subjects.length === 0
                    ? "Create a subject first, then upload a PDF, PPTX, or DOCX file from the panel on this page."
                    : "Choose a PDF, PPTX, or DOCX file in the upload panel. It is sent to private storage and processed by the worker."}
                </p>
              </div>
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-5 py-8 text-center">
              <p className="text-[12px] font-semibold text-foreground">No documents match these filters</p>
              <p className="max-w-md text-[11px] leading-relaxed text-foreground-secondary">
                Try a different search, subject, or status.
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                Clear filters
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {filteredDocuments.map((document) => (
                <RemoteDocumentRow
                  key={document.id}
                  document={document}
                  subjectName={subjectNameById.get(document.subject_id) ?? "No subject"}
                  selected={selectedDocumentId === document.id}
                  onSelect={() => setSelectedDocumentId(document.id)}
                  onPreview={() => setPreviewDocument(document)}
                  onDelete={() => setDocumentToDelete(document.id)}
                />
              ))}
            </ul>
          )}
        </section>

        {/* Upload + inspector */}
        <div className="min-w-0 space-y-4">
          <section className="panel overflow-hidden">
            <div className="panel-head px-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-teal/20 bg-teal/10 text-teal">
                  <UploadCloud aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
                <div>
                  <h3 className="font-heading text-[12.5px] font-bold text-foreground">
                    Add study material
                  </h3>
                  <p className="text-[10px] text-foreground-muted">PDF, PPTX or DOCX · up to 25 MB</p>
                </div>
              </div>
            </div>
            <div className="space-y-3 p-3.5">
              {subjects.length > 0 ? (
                <div className="space-y-1.5">
                  <Label htmlFor="remote-upload-subject" className="text-[11px]">
                    Add to subject
                  </Label>
                  <select
                    id="remote-upload-subject"
                    value={uploadSubjectId}
                    onChange={(event) => setUploadSubjectId(event.target.value)}
                    disabled={uploadMutation.isPending}
                    className="h-9 w-full rounded-lg border border-border bg-canvas/70 px-2.5 text-xs text-foreground-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <UploadInterface
                key={uploadNonce}
                disabled={subjects.length === 0 || uploadMutation.isPending}
                hideSelectedFile
                helperText="The file is checked for type and size, then uploaded to private Supabase Storage."
                onFileValidated={(file) => {
                  setPendingFile(file);
                  setUploadError(null);
                  setUploadTitle(file.name.replace(/\.[^.]+$/, ""));
                  if (!uploadSubjectId && subjects[0]) setUploadSubjectId(subjects[0].id);
                }}
              />

              {pendingFile ? (
                <div className="space-y-2.5 rounded-xl border border-border bg-canvas/40 p-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{pendingFile.name}</p>
                      <p className="font-mono text-[10.5px] text-foreground-secondary">
                        {formatFileSize(pendingFile.size)} · ready to upload
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="remote-upload-title" className="text-[11px]">
                      Title (optional)
                    </Label>
                    <Input
                      id="remote-upload-title"
                      value={uploadTitle}
                      onChange={(event) => setUploadTitle(event.target.value)}
                      disabled={uploadMutation.isPending}
                      className="h-8 text-[11.5px]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1"
                      disabled={!uploadSubjectId || uploadMutation.isPending || subjects.length === 0}
                      onClick={() => {
                        if (!uploadSubjectId || !pendingFile) return;
                        setUploadError(null);
                        uploadMutation.mutate({
                          file: pendingFile,
                          subjectId: uploadSubjectId,
                          title: uploadTitle,
                        });
                      }}
                    >
                      {uploadMutation.isPending ? (
                        <>
                          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                          Uploading…
                        </>
                      ) : uploadError ? (
                        "Retry upload"
                      ) : (
                        "Upload and process"
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={uploadMutation.isPending}
                      onClick={() => {
                        setPendingFile(null);
                        setUploadError(null);
                        setUploadTitle("");
                        setUploadNonce((value) => value + 1);
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                  {uploadError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-[11px] leading-relaxed text-danger"
                    >
                      {uploadError}
                    </div>
                  ) : null}
                </div>
              ) : subjects.length === 0 ? (
                <p className="rounded-lg border border-border bg-canvas/40 px-3 py-2 text-[10.5px] leading-relaxed text-foreground-secondary">
                  Create a subject first. Files must belong to one of your subjects.
                </p>
              ) : (
                <p className="text-[10px] leading-relaxed text-foreground-muted">
                  Select a file above. Nothing is uploaded until you press “Upload and process”.
                </p>
              )}

              <p className="text-[10px] leading-relaxed text-foreground-muted">
                File bytes go to a private storage bucket. Access uses your signed-in session only.
              </p>
            </div>
          </section>

          <section className="panel overflow-hidden" aria-label="Document inspector">
            <div className="panel-head px-4">
              <div>
                <p className="eyebrow">Inspector</p>
                <h3 className="mt-0.5 font-heading text-[12.5px] font-bold text-foreground">
                  Document status
                </h3>
              </div>
              {inspectorDocument ? (
                <Badge variant={STATUS_BADGE[inspectorDocument.processing_status].variant}>
                  {STATUS_BADGE[inspectorDocument.processing_status].label}
                </Badge>
              ) : null}
            </div>
            {inspectorDocument ? (
              <div className="space-y-3.5 p-3.5">
                <div className="flex gap-3">
                  <div className="flex h-16 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-canvas/60">
                    <FileText aria-hidden="true" className="h-4 w-4 text-teal" />
                    <span className="mt-1 font-mono text-[8px] uppercase text-foreground-muted">
                      {FILE_TYPE_LABEL[inspectorDocument.file_type]}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="break-all text-[12px] font-semibold leading-snug text-foreground">
                      {inspectorDocument.original_filename}
                    </p>
                    <p className="mt-1 text-[10.5px] text-foreground-secondary">
                      {formatFileSize(inspectorDocument.file_size_bytes)} ·{" "}
                      {inspectorDocument.file_type.toUpperCase()}
                      {inspectorDocument.page_count ? ` · ${inspectorDocument.page_count} pages` : ""}
                    </p>
                    <p className="mt-0.5 text-[10px] text-foreground-muted">
                      {inspectorDocument.processing_status === "completed"
                        ? `Processed ${inspectorDocument.created_at ? "and stored" : ""} in private storage.`
                        : "The worker updates this state from real job progress."}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-y border-border py-2.5 text-[10.5px]">
                  <div>
                    <dt className="text-foreground-muted">Subject</dt>
                    <dd className="truncate text-foreground-secondary">
                      {subjectNameById.get(inspectorDocument.subject_id) ?? "No subject"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-foreground-muted">Uploaded</dt>
                    <dd className="text-foreground-secondary">
                      {formatShortDate(inspectorDocument.created_at)}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-foreground-muted">Processing</dt>
                    <dd className="text-foreground-secondary">
                      {STATUS_BADGE[inspectorDocument.processing_status].label}
                      {inspectorDocument.ocr_used ? " · OCR text was used" : ""}
                    </dd>
                  </div>
                </dl>

                {inspectorDocument.error_message ? (
                  <p className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-[10.5px] leading-relaxed text-danger">
                    {inspectorDocument.error_message}
                  </p>
                ) : null}

                <div>
                  <p className="eyebrow mb-2">Pipeline</p>
                  <ol className="space-y-2 text-[11px]">
                    <li className="flex items-start gap-2 text-foreground-secondary">
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                      <span>Uploaded to private storage</span>
                    </li>
                    <li className="flex items-start gap-2 text-foreground-secondary">
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                      <span>Document record and processing job created</span>
                    </li>
                    <li
                      className={cn(
                        "flex items-start gap-2",
                        inspectorDocument.processing_status === "failed"
                          ? "text-danger"
                          : "text-foreground-secondary",
                      )}
                    >
                      {inspectorDocument.processing_status === "completed" ? (
                        <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                      ) : inspectorDocument.processing_status === "failed" ? (
                        <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Clock3 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground-muted" />
                      )}
                      <span>
                        {inspectorDocument.processing_status === "completed"
                          ? "Worker finished extraction and indexing"
                          : inspectorDocument.processing_status === "failed"
                            ? "Worker could not finish processing"
                            : "Worker extraction and indexing in progress"}
                      </span>
                    </li>
                  </ol>
                </div>

                {inspectorDocument.processing_status === "completed" ? (
                  <div className="flex flex-col gap-2">
                    {inspectorDocument.file_type === "pdf" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => setPreviewDocument(inspectorDocument)}
                      >
                        <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                        Preview PDF
                      </Button>
                    ) : (
                      <p className="rounded-lg border border-border bg-canvas/40 px-3 py-2 text-[10px] leading-relaxed text-foreground-muted">
                        In-browser preview is available for PDF files only. This{" "}
                        {inspectorDocument.file_type.toUpperCase()} file is still processed and ready in
                        Learning Studio.
                      </p>
                    )}
                    <Button asChild variant="secondary" size="sm" className="w-full">
                      <Link to={`/studio?doc=${inspectorDocument.id}`}>
                        <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
                        Open in Learning Studio
                      </Link>
                    </Button>
                  </div>
                ) : inspectorDocument.processing_status === "failed" ? (
                  <p className="text-[10px] leading-relaxed text-foreground-muted">
                    Use the Retry button on the document row. The same file is kept in private storage
                    and queued again.
                  </p>
                ) : (
                  <p className="text-[10px] leading-relaxed text-foreground-muted">
                    Preview and Learning Studio open when processing completes. Keep this page open or
                    come back later; status is saved on the server.
                  </p>
                )}
              </div>
            ) : (
              <p className="px-4 py-5 text-[11px] leading-relaxed text-foreground-secondary">
                Select an uploaded document to see its metadata and real pipeline state.
              </p>
            )}
          </section>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Uploaded files are stored in private Supabase Storage and linked to your account. Processing
        runs in the backend worker; a failed job shows the real error and can be queued again.
      </p>

      {/* Subject dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditingSubject(null);
            setSubjectFormError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSubject ? "Edit subject" : "Create a subject"}</DialogTitle>
            <DialogDescription>
              {editingSubject
                ? "Rename this subject or change its accent. Documents stay linked."
                : "Group study materials, notes and revisions under one subject."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitSubject} noValidate className="mt-4 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="remote-subject-name">Subject name</Label>
              <Input
                id="remote-subject-name"
                placeholder="e.g., Operating Systems"
                value={subjectForm.name}
                onChange={(event) =>
                  setSubjectForm((form) => ({ ...form, name: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="remote-subject-desc">
                Description <span className="font-normal text-foreground-muted">(optional)</span>
              </Label>
              <Textarea
                id="remote-subject-desc"
                placeholder="What are you working to understand?"
                value={subjectForm.description}
                onChange={(event) =>
                  setSubjectForm((form) => ({ ...form, description: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="remote-subject-color">Subject accent</Label>
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-7 w-7 rounded-lg border border-primary/30"
                  style={{ backgroundColor: subjectForm.colorHex }}
                />
                <Input
                  id="remote-subject-color"
                  className="font-mono"
                  value={subjectForm.colorHex}
                  onChange={(event) =>
                    setSubjectForm((form) => ({ ...form, colorHex: event.target.value }))
                  }
                />
              </div>
            </div>
            {subjectFormError ? (
              <div
                role="alert"
                className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger"
              >
                {subjectFormError}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={subjectMutation.isPending}>
                {subjectMutation.isPending
                  ? "Saving…"
                  : editingSubject
                    ? "Save changes"
                    : "Save subject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(subjectToDelete)}
        onOpenChange={(open) => setSubjectToDelete(open ? subjectToDelete : null)}
        title="Delete this subject?"
        description={`"${subjectName}" and all of its documents and stored files will be removed from your account.`}
        confirmLabel="Delete subject"
        onConfirm={() => {
          if (subjectToDelete) {
            if (subjectFilter === subjectToDelete) setSubjectFilter("all");
            deleteSubjectMutation.mutate(subjectToDelete);
          }
          setSubjectToDelete(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(documentToDelete)}
        onOpenChange={(open) => setDocumentToDelete(open ? documentToDelete : null)}
        title="Delete this document?"
        description={`"${documentToDeleteItem?.original_filename ?? "This document"}" and its stored file will be removed from your account.`}
        confirmLabel="Delete document"
        onConfirm={() => {
          if (documentToDelete) {
            if (selectedDocumentId === documentToDelete) setSelectedDocumentId("");
            if (previewDocument?.id === documentToDelete) setPreviewDocument(null);
            deleteDocumentMutation.mutate(documentToDelete);
          }
          setDocumentToDelete(null);
        }}
      />

      {previewDocument ? (
        <Suspense fallback={null}>
          <PdfPreviewDialog
            open={Boolean(previewDocument)}
            onOpenChange={(open) => {
              if (!open) setPreviewDocument(null);
            }}
            documentId={previewDocument?.id ?? null}
            filename={previewDocument?.original_filename ?? ""}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
