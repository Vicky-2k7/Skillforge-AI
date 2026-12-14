import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { FileStack, FileText, FolderKanban, FolderPlus, Trash2, UploadCloud } from "lucide-react";
import { useForm } from "react-hook-form";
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
  DialogTrigger,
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
} from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import { formatFileSize, formatShortDate } from "@/utils/formatters";

const subjectSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required.").max(120, "Use 120 characters or fewer."),
  description: z.string().trim().max(400, "Use 400 characters or fewer.").optional(),
  colorHex: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Use a 6-digit hex color like #2DD4BF."),
});

type SubjectFormValues = z.infer<typeof subjectSchema>;

const FILE_TYPE_LABEL = { pdf: "PDF", pptx: "PPTX", docx: "DOCX" } as const;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown local storage error.";
}

export function LibraryPage() {
  const { toast } = useToast();
  const { data: subjects } = useSubjects();
  const { data: documents } = useDocuments();
  const createSubject = useCreateSubject();
  const deleteSubject = useDeleteSubject();
  const addDocument = useAddDocument();
  const removeDocument = useRemoveDocument();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [uploadSubjectId, setUploadSubjectId] = useState<string>("");
  const [subjectToDelete, setSubjectToDelete] = useState<string | null>(null);
  const [documentToRemove, setDocumentToRemove] = useState<string | null>(null);

  const activeSubjectId = uploadSubjectId || subjects[0]?.id || "";
  const activeSubject = subjects.find((subject) => subject.id === activeSubjectId) ?? null;

  const documentsBySubject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const document of documents) {
      counts.set(document.subject_id, (counts.get(document.subject_id) ?? 0) + 1);
    }
    return counts;
  }, [documents]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubjectFormValues>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { name: "", description: "", colorHex: "#2DD4BF" },
  });

  const onCreateSubject = (values: SubjectFormValues) => {
    createSubject.mutate(
      {
        name: values.name,
        description: values.description,
        color_hex: values.colorHex.toUpperCase(),
      },
      {
        onSuccess: () => {
          setDialogOpen(false);
          reset();
          toast({
            variant: "success",
            title: "Subject saved on this device",
            description: `"${values.name.trim()}" is stored in this browser only until accounts are connected.`,
          });
        },
        onError: (error) => {
          toast({ variant: "error", title: "Subject was not saved", description: errorMessage(error) });
        },
      },
    );
  };

  const subjectName = subjects.find((item) => item.id === subjectToDelete)?.name ?? "this subject";
  const documentName =
    documents.find((item) => item.id === documentToRemove)?.original_filename ?? "this document";

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-foreground-muted">Organize your sources</p>
          <h2 className="mt-1.5 font-heading text-xl font-bold tracking-tight text-foreground">Your study materials</h2>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-foreground-secondary">
            Keep notes, readings, and course documents together by subject.
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="w-fit">
              <FolderPlus aria-hidden="true" className="h-4 w-4" />
              New subject
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create a subject</DialogTitle>
              <DialogDescription>
                Group study materials, topics, mastery, and revisions under one subject.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onCreateSubject)} noValidate className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="subject-name">Subject name</Label>
                <Input
                  id="subject-name"
                  placeholder="e.g., Operating Systems"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "subject-name-error" : undefined}
                  {...register("name")}
                />
                {errors.name ? <p id="subject-name-error" className="text-xs text-danger">{errors.name.message}</p> : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="subject-desc">Description <span className="font-normal text-foreground-muted">(optional)</span></Label>
                <Textarea
                  id="subject-desc"
                  placeholder="What are you working to understand?"
                  {...register("description")}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="subject-color">Subject accent</Label>
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-7 w-7 rounded-lg border border-primary/30 bg-primary/15" />
                  <Input id="subject-color" className="font-mono" {...register("colorHex")} />
                </div>
                {errors.colorHex ? <p className="text-xs text-danger">{errors.colorHex.message}</p> : null}
              </div>

              <p className="rounded-lg border border-border bg-canvas/40 px-3 py-2 text-[10px] leading-relaxed text-foreground-muted">
                Subjects are saved in this browser only. Account sync arrives with the backend.
              </p>

              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save subject</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </section>

      <section className="grid gap-5 xl:grid-cols-[0.82fr_1.18fr]">
        <div className="flex flex-col rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-elevated text-foreground-secondary">
                <FolderKanban aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Subjects</h3>
                <p className="mt-0.5 text-[11px] text-foreground-muted">Grouped study material</p>
              </div>
            </div>
            <span className="text-[10px] font-medium text-foreground-muted">
              {subjects.length === 0 ? "No subjects yet" : `${subjects.length} saved`}
            </span>
          </div>

          <div className={`flex flex-1 flex-col ${subjects.length === 0 ? "justify-center" : "pt-1"}`}>
            {subjects.length === 0 ? (
              <EmptyState
                className="min-h-0 border-0 bg-transparent px-1 py-8"
                icon={<FolderKanban className="h-5 w-5" />}
                title="Start with a subject"
                description="Create a space for a class, an exam, or a learning goal. Documents and topics will live here."
                action={
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDialogOpen(true)}>
                    <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
                    New subject
                  </Button>
                }
              />
            ) : (
              <ul className="mt-2 space-y-1.5">
                {subjects.map((subject) => (
                  <li
                    key={subject.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border bg-canvas/35 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: subject.color_hex }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-foreground">{subject.name}</p>
                        <p className="mt-0.5 truncate text-[10px] text-foreground-muted">
                          {documentsBySubject.get(subject.id) ?? 0} document
                          {(documentsBySubject.get(subject.id) ?? 0) === 1 ? "" : "s"}
                          {subject.description ? ` · ${subject.description}` : ""}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      aria-label={`Delete subject ${subject.name}`}
                      onClick={() => setSubjectToDelete(subject.id)}
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-foreground-secondary" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="mt-4 border-t border-border pt-3 text-[10px] leading-relaxed text-foreground-muted">
            Subjects are kept in this browser. They are not synced to an account yet.
          </p>
        </div>

        <div className="flex flex-col rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal/20 bg-teal/10 text-teal">
                <UploadCloud aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Add study material</h3>
                <p className="mt-0.5 text-[11px] text-foreground-muted">PDF, PowerPoint, or Word document · up to 25 MB</p>
              </div>
            </div>
            <span className="text-[10px] font-medium text-foreground-muted">
              {subjects.length === 0 ? "Create a subject first" : "Stored on this device"}
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-center gap-4 pt-5">
            {subjects.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="upload-subject">Add to subject</Label>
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
                      toast({ variant: "error", title: "File was not added", description: errorMessage(error) });
                    },
                  },
                );
              }}
            />

            <p className="text-[10px] leading-relaxed text-foreground-muted">
              Only the file name, type, and size are stored in this browser. File contents are not read
              and not uploaded.
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-foreground-muted">Recently added</p>
            <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">Documents</h3>
          </div>
          <span className="text-[10px] font-medium text-foreground-muted">
            {documents.length === 0 ? "Nothing added yet" : `${documents.length} saved in this browser`}
          </span>
        </div>

        {documents.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-canvas/25 px-5 py-7 text-center sm:flex-row sm:gap-4 sm:px-6 sm:text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
              <FileStack aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-foreground">No documents yet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-secondary">
                Add a PDF, PPTX, or DOCX file above. Its details appear here, and processing starts
                once the document service is connected.
              </p>
            </div>
          </div>
        ) : (
          <ul className="space-y-2">
            {documents.map((document) => {
              const subject = subjects.find((item) => item.id === document.subject_id);
              return (
                <li
                  key={document.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated text-teal">
                      <FileText aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[12px] font-semibold text-foreground">
                          {document.original_filename}
                        </p>
                        <Badge variant="secondary" className="font-mono uppercase">
                          {FILE_TYPE_LABEL[document.file_type]}
                        </Badge>
                        <Badge variant="warning">Not uploaded</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-foreground-secondary">
                        {formatFileSize(document.file_size_bytes)} · Added {formatShortDate(document.created_at)}
                        {subject ? ` · ${subject.name}` : " · No subject"}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-fit"
                    onClick={() => setDocumentToRemove(document.id)}
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        {activeSubject ? (
          <p className="mt-3 text-[10px] text-foreground-muted">
            New files are added to <span className="font-semibold text-foreground-secondary">{activeSubject.name}</span>.
          </p>
        ) : null}
      </section>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Library storage and document processing are not connected yet. Subjects and file details are
        kept on this device only. No file is uploaded, read, or processed.
      </p>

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
            toast({ variant: "success", title: "Subject deleted from this device" });
          }
          setSubjectToDelete(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(documentToRemove)}
        onOpenChange={(open) => setDocumentToRemove(open ? documentToRemove : null)}
        title="Remove this document?"
        description={`"${documentName}" is removed from this browser. The original file on your device is not touched.`}
        confirmLabel="Remove document"
        onConfirm={() => {
          if (documentToRemove) {
            removeDocument.mutate(documentToRemove);
            toast({ variant: "success", title: "Document removed from this device" });
          }
          setDocumentToRemove(null);
        }}
      />
    </div>
  );
}
