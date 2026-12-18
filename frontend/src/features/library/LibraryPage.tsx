import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { appConfig } from "@/app/config";
import { RemoteLibraryPage } from "@/features/library/RemoteLibraryPage";
import {
  BookOpen,
  Check,
  CircleDashed,
  Clock3,
  FileStack,
  FileText,
  FolderKanban,
  FolderPlus,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/StateViews";
import { UploadInterface } from "@/components/common/UploadInterface";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  useAddDocument,
  useCreateSubject,
  useDeleteSubject,
  useDocuments,
  useRemoveDocument,
  useSubjects,
  useUpdateSubject,
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { LocalDocument, LocalSubject } from "@/services/localWorkspace";
import { cn } from "@/utils/cn";
import { formatFileSize, formatShortDate } from "@/utils/formatters";

const subjectSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required.").max(120, "Use 120 characters or fewer."),
  description: z.string().trim().max(400, "Use 400 characters or fewer.").optional(),
  colorHex: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Use a 6-digit hex color like #2DD4BF."),
});

type SubjectFormValues = z.infer<typeof subjectSchema>;

const FILE_TYPE_LABEL = { pdf: "PDF", pptx: "PPTX", docx: "DOCX" } as const;

type SortBy = "newest" | "name" | "size";
type StatusFilter = "all" | "validated" | "uploaded" | "processed";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown local storage error.";
}

function PipelineStage({
  state,
  title,
  detail,
}: {
  state: "done" | "waiting";
  title: string;
  detail: string;
}) {
  return (
    <li className="flex gap-2.5">
      <span
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          state === "done"
            ? "border-teal/40 bg-teal/15 text-teal"
            : "border-border bg-elevated text-foreground-muted",
        )}
      >
        {state === "done" ? (
          <Check aria-hidden="true" className="h-2.5 w-2.5" />
        ) : (
          <CircleDashed aria-hidden="true" className="h-2.5 w-2.5" />
        )}
      </span>
      <div className="min-w-0">
        <p
          className={cn(
            "text-[11px] font-semibold",
            state === "done" ? "text-foreground" : "text-foreground-secondary",
          )}
        >
          {title}
        </p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-muted">{detail}</p>
      </div>
    </li>
  );
}

function LocalLibraryPage() {
  const { toast } = useToast();
  const { data: subjects } = useSubjects();
  const { data: documents } = useDocuments();
  const createSubject = useCreateSubject();
  const updateSubject = useUpdateSubject();
  const deleteSubject = useDeleteSubject();
  const addDocument = useAddDocument();
  const removeDocument = useRemoveDocument();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<LocalSubject | null>(null);
  const [uploadSubjectId, setUploadSubjectId] = useState<string>("");
  const [subjectToDelete, setSubjectToDelete] = useState<string | null>(null);
  const [documentToRemove, setDocumentToRemove] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [selectedDocumentId, setSelectedDocumentId] = useState<string>("");

  const activeSubjectId = uploadSubjectId || subjects[0]?.id || "";
  const activeSubject = subjects.find((subject) => subject.id === activeSubjectId) ?? null;

  const documentsBySubject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const document of documents) {
      counts.set(document.subject_id, (counts.get(document.subject_id) ?? 0) + 1);
    }
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = documents.filter((document) => {
      if (query && !document.original_filename.toLowerCase().includes(query)) return false;
      if (subjectFilter === "none" && document.subject_id !== "") return false;
      if (subjectFilter !== "all" && subjectFilter !== "none" && document.subject_id !== subjectFilter) {
        return false;
      }
      // Local records are validated on this device but never uploaded or processed.
      if (statusFilter === "uploaded" || statusFilter === "processed") return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.original_filename.localeCompare(b.original_filename);
      if (sortBy === "size") return b.file_size_bytes - a.file_size_bytes;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [documents, search, subjectFilter, statusFilter, sortBy]);

  const filtersActive =
    search.trim().length > 0 || subjectFilter !== "all" || statusFilter !== "all";

  const inspectorDocument: LocalDocument | null =
    documents.find((document) => document.id === selectedDocumentId) ??
    filteredDocuments[0] ??
    documents[0] ??
    null;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubjectFormValues>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { name: "", description: "", colorHex: "#2DD4BF" },
  });

  const openCreateDialog = () => {
    setEditingSubject(null);
    reset({ name: "", description: "", colorHex: "#2DD4BF" });
    setDialogOpen(true);
  };

  const openEditDialog = (subject: LocalSubject) => {
    setEditingSubject(subject);
    reset({
      name: subject.name,
      description: subject.description ?? "",
      colorHex: subject.color_hex,
    });
    setDialogOpen(true);
  };

  const onSubmitSubject = (values: SubjectFormValues) => {
    const payload = {
      name: values.name,
      description: values.description,
      color_hex: values.colorHex.toUpperCase(),
    };
    const onSuccess = () => {
      setDialogOpen(false);
      setEditingSubject(null);
      reset();
      toast({
        variant: "success",
        title: editingSubject ? "Subject updated on this device" : "Subject saved on this device",
        description: `"${values.name.trim()}" is stored in this browser only until accounts are connected.`,
      });
    };
    const onError = (error: unknown) => {
      toast({
        variant: "error",
        title: editingSubject ? "Subject was not updated" : "Subject was not saved",
        description: errorMessage(error),
      });
    };
    if (editingSubject) {
      updateSubject.mutate({ id: editingSubject.id, ...payload }, { onSuccess, onError });
    } else {
      createSubject.mutate(payload, { onSuccess, onError });
    }
  };

  const clearFilters = () => {
    setSearch("");
    setSubjectFilter("all");
    setStatusFilter("all");
    setSortBy("newest");
  };

  const subjectName = subjects.find((item) => item.id === subjectToDelete)?.name ?? "this subject";
  const documentName =
    documents.find((item) => item.id === documentToRemove)?.original_filename ?? "this document";

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">Document and knowledge library</p>
          <h2 className="mt-1 font-heading text-[20px] font-bold leading-tight text-foreground">
            Your study materials
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Organize files by subject. Files are validated on this device; upload and processing
            start when the document service is connected.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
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

      <div className="grid min-w-0 gap-4 xl:grid-cols-[224px_minmax(0,1fr)_312px]">
        {/* Subject rail */}
        <aside className="panel flex h-fit min-w-0 flex-col overflow-hidden">
          <div className="panel-head px-3.5">
            <div className="flex items-center gap-2">
              <FolderKanban aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
              <h3 className="font-heading text-[12.5px] font-bold text-foreground">Subjects</h3>
            </div>
            <span className="meta normal-case tracking-normal">
              {subjects.length === 0 ? "No subjects yet" : `${subjects.length} saved`}
            </span>
          </div>

          {subjects.length === 0 ? (
            <EmptyState
              className="min-h-0 border-0 bg-transparent px-3 py-6"
              icon={<FolderKanban className="h-4 w-4" />}
              title="Start with a subject"
              description="Create a space for a class, an exam, or a learning goal."
              action={
                <Button type="button" variant="secondary" size="sm" onClick={openCreateDialog}>
                  <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
                  New subject
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border/70">
              {subjects.map((subject) => {
                const count = documentsBySubject.get(subject.id) ?? 0;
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
                      className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                      aria-pressed={isSelected}
                      title={`Filter documents by ${subject.name}`}
                    >
                      <p className="truncate text-[12px] font-semibold text-foreground">
                        {subject.name}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-foreground-muted">
                        {count} document{count === 1 ? "" : "s"}
                        {subject.description ? ` · ${subject.description}` : ""}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-100 xl:opacity-0 xl:transition-opacity xl:group-hover:opacity-100 xl:group-focus-within:opacity-100">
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
            Subjects live in this browser. Select a subject to filter documents.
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
              {documents.length === 0
                ? "Nothing added yet"
                : `${documents.length} saved in this browser`}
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
              <label className="sr-only" htmlFor="doc-subject-filter">
                Filter by subject
              </label>
              <select
                id="doc-subject-filter"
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
                <option value="none">No subject</option>
              </select>
              <label className="sr-only" htmlFor="doc-status-filter">
                Filter by upload status
              </label>
              <select
                id="doc-status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                className="h-8 rounded-lg border border-border bg-canvas/70 px-2 text-[11px] text-foreground-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="all">All statuses</option>
                <option value="validated">Validated locally</option>
                <option value="uploaded">Uploaded</option>
                <option value="processed">Processed</option>
              </select>
              <label className="sr-only" htmlFor="doc-sort">
                Sort documents
              </label>
              <select
                id="doc-sort"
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

          {documents.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-5 py-9 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
                <FileStack aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold text-foreground">No documents yet</p>
                <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-foreground-secondary">
                  Create a subject, then add a PDF, PPTX, or DOCX file with the panel on this page.
                  Its details appear here with a validation status.
                </p>
              </div>
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-5 py-8 text-center">
              <p className="text-[12px] font-semibold text-foreground">No documents match these filters</p>
              <p className="max-w-md text-[11px] leading-relaxed text-foreground-secondary">
                {statusFilter === "uploaded" || statusFilter === "processed"
                  ? "No document has been uploaded or processed yet. Local records are validated on this device only."
                  : "Try a different search, subject, or status."}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                Clear filters
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {filteredDocuments.map((document) => {
                const subject = subjects.find((item) => item.id === document.subject_id);
                const isSelected = inspectorDocument?.id === document.id;
                return (
                  <li
                    key={document.id}
                    className={cn(
                      "flex flex-col gap-2 px-4 py-3 transition-colors sm:flex-row sm:items-center sm:gap-3",
                      isSelected ? "bg-primary/[0.045]" : "hover:bg-elevated/30",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDocumentId(document.id)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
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
                          <Badge variant="cyan" className="px-1.5 py-0.5 text-[9px]">
                            Validated locally
                          </Badge>
                          <Badge variant="warning" className="px-1.5 py-0.5 text-[9px]">
                            Not uploaded
                          </Badge>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-foreground-secondary">
                          <span className="font-mono">{formatFileSize(document.file_size_bytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{subject ? subject.name : "No subject"}</span>
                          <span aria-hidden="true">·</span>
                          <span>Added {formatShortDate(document.created_at)}</span>
                          {document.last_opened_at ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-foreground-muted">
                                <Clock3 aria-hidden="true" className="h-3 w-3" />
                                Opened {formatShortDate(document.last_opened_at)}
                              </span>
                            </>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5 pl-12 sm:pl-0">
                      <Button asChild variant="secondary" size="sm" className="h-7 px-2.5 text-[11px]">
                        <Link to={`/studio?doc=${document.id}`} aria-label={`Open ${document.original_filename} in Learning Studio`}>
                          <BookOpen aria-hidden="true" className="h-3 w-3" />
                          Study
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Remove ${document.original_filename}`}
                        onClick={() => setDocumentToRemove(document.id)}
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-secondary" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {documents.length > 0 ? (
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-[10px] text-foreground-muted">
              <span>
                Showing {filteredDocuments.length} of {documents.length} saved record
                {documents.length === 1 ? "" : "s"}.
              </span>
              {activeSubject ? (
                <span>
                  New files go to{" "}
                  <span className="font-semibold text-foreground-secondary">{activeSubject.name}</span>.
                </span>
              ) : null}
            </footer>
          ) : null}
        </section>

        {/* Side column: upload + inspector */}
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
                  <Label htmlFor="upload-subject" className="text-[11px]">
                    Add to subject
                  </Label>
                  <Select value={activeSubjectId} onValueChange={setUploadSubjectId}>
                    <SelectTrigger id="upload-subject">
                      <SelectValue placeholder="Choose a subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {subjects.map((subject) => (
                        <SelectItem key={subject.id} value={subject.id}>
                          {subject.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <UploadInterface
                disabled={subjects.length === 0}
                disabledHint="Create a subject first"
                onFileValidated={(file) => {
                  if (!activeSubjectId) {
                    toast({
                      variant: "error",
                      title: "File was not added",
                      description: "Create a subject before you add study material.",
                    });
                    return;
                  }
                  addDocument.mutate(
                    {
                      subject_id: activeSubjectId,
                      original_filename: file.name,
                      title: file.name.replace(/\.[^.]+$/, ""),
                      file_type: file.name.toLowerCase().endsWith(".pdf")
                        ? "pdf"
                        : file.name.toLowerCase().endsWith(".pptx")
                          ? "pptx"
                          : "docx",
                      file_size_bytes: file.size,
                    },
                    {
                      onSuccess: () => {
                        toast({
                          variant: "success",
                          title: "File details saved on this device",
                          description: `${file.name} passed the type and 25 MB size checks. The file itself is not uploaded.`,
                        });
                      },
                      onError: (error) => {
                        toast({
                          variant: "error",
                          title: "File was not added",
                          description: errorMessage(error),
                        });
                      },
                    },
                  );
                }}
              />

              <p className="text-[10px] leading-relaxed text-foreground-muted">
                Only the file name, type, and size are stored in this browser. File contents are not
                read and not uploaded.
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
              {inspectorDocument ? <Badge variant="warning">Not processed</Badge> : null}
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
                    </p>
                    <p className="mt-0.5 text-[10px] text-foreground-muted">
                      No page preview. File bytes are not stored in this browser.
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-y border-border py-2.5 text-[10.5px]">
                  <div>
                    <dt className="text-foreground-muted">Subject</dt>
                    <dd className="truncate text-foreground-secondary">
                      {subjects.find((item) => item.id === inspectorDocument.subject_id)?.name ??
                        "No subject"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-foreground-muted">Added</dt>
                    <dd className="text-foreground-secondary">
                      {formatShortDate(inspectorDocument.created_at)}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-foreground-muted">Last opened</dt>
                    <dd className="text-foreground-secondary">
                      {inspectorDocument.last_opened_at
                        ? formatShortDate(inspectorDocument.last_opened_at)
                        : "Not opened in Learning Studio yet"}
                    </dd>
                  </div>
                </dl>

                <div>
                  <p className="eyebrow mb-2">Pipeline</p>
                  <ol className="space-y-2.5">
                    <PipelineStage
                      state="done"
                      title="Selected locally"
                      detail="Chosen from this device."
                    />
                    <PipelineStage
                      state="done"
                      title="Validated locally"
                      detail="Extension, MIME type, non-empty file and 25 MB limit passed."
                    />
                    <PipelineStage
                      state="waiting"
                      title="Uploaded to backend"
                      detail="Needs private object storage and the documents API."
                    />
                    <PipelineStage
                      state="waiting"
                      title="Processing completed"
                      detail="Needs text extraction and the document worker."
                    />
                  </ol>
                </div>

                <Button asChild variant="secondary" size="sm" className="w-full">
                  <Link to={`/studio?doc=${inspectorDocument.id}`}>
                    <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
                    Open in Learning Studio
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="px-4 py-5 text-[11px] leading-relaxed text-foreground-secondary">
                Add a document to see its metadata and pipeline state. Select a row to inspect it.
              </p>
            )}
          </section>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Library storage and document processing are not connected yet. Subjects, file details and
        notes are kept on this device only. No file is uploaded, read, or processed, and clearing
        site data removes every local record.
      </p>

      {/* Create / edit subject dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingSubject(null);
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
          <form onSubmit={handleSubmit(onSubmitSubject)} noValidate className="mt-4 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="subject-name">Subject name</Label>
              <Input
                id="subject-name"
                placeholder="e.g., Operating Systems"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "subject-name-error" : undefined}
                {...register("name")}
              />
              {errors.name ? (
                <p id="subject-name-error" className="text-xs text-danger">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subject-desc">
                Description <span className="font-normal text-foreground-muted">(optional)</span>
              </Label>
              <Textarea
                id="subject-desc"
                placeholder="What are you working to understand?"
                {...register("description")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subject-color">Subject accent</Label>
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="h-7 w-7 rounded-lg border border-primary/30 bg-primary/15" />
                <Input id="subject-color" className="font-mono" {...register("colorHex")} />
              </div>
              {errors.colorHex ? (
                <p className="text-xs text-danger">{errors.colorHex.message}</p>
              ) : null}
            </div>

            <p className="rounded-lg border border-border bg-canvas/40 px-3 py-2 text-[10px] leading-relaxed text-foreground-muted">
              Subjects are saved in this browser only. Account sync arrives with the backend.
            </p>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingSubject ? "Save changes" : "Save subject"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(subjectToDelete)}
        onOpenChange={(open) => setSubjectToDelete(open ? subjectToDelete : null)}
        title="Delete this subject?"
        description={`"${subjectName}" is removed from this browser. Its documents stay in the list but lose the subject.`}
        confirmLabel="Delete subject"
        onConfirm={() => {
          if (subjectToDelete) {
            deleteSubject.mutate(subjectToDelete);
            if (uploadSubjectId === subjectToDelete) setUploadSubjectId("");
            if (subjectFilter === subjectToDelete) setSubjectFilter("all");
            toast({ variant: "success", title: "Subject deleted from this device" });
          }
          setSubjectToDelete(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(documentToRemove)}
        onOpenChange={(open) => setDocumentToRemove(open ? documentToRemove : null)}
        title="Remove this document?"
        description={`"${documentName}" is removed from this browser, along with its notes and flashcards. The original file on your device is not touched.`}
        confirmLabel="Remove document"
        onConfirm={() => {
          if (documentToRemove) {
            removeDocument.mutate(documentToRemove);
            if (selectedDocumentId === documentToRemove) setSelectedDocumentId("");
            toast({ variant: "success", title: "Document removed from this device" });
          }
          setDocumentToRemove(null);
        }}
      />
    </div>
  );
}

/** Remote mode talks to the SkillForge API; without Supabase config the local page stays active. */
export function LibraryPage() {
  return appConfig.isAuthConfigured ? <RemoteLibraryPage /> : <LocalLibraryPage />;
}
