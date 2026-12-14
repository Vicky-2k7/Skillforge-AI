import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { FileStack, FolderKanban, FolderPlus, UploadCloud } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { EmptyState } from "@/components/common/StateViews";
import { UploadInterface } from "@/components/common/UploadInterface";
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/useToast";

const subjectSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required.").max(120),
  description: z.string().trim().max(400).optional(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a 6-digit hex color like #2DD4BF."),
});

type SubjectFormValues = z.infer<typeof subjectSchema>;

export function LibraryPage() {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);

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
    toast({
      variant: "warning",
      title: "Subject details validated",
      description: `"${values.name}" is ready to save when library storage is connected.`,
    });
    setDialogOpen(false);
    reset();
  };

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
                <Input id="subject-name" placeholder="e.g., Operating Systems" {...register("name")} />
                {errors.name ? <p className="text-xs text-danger">{errors.name.message}</p> : null}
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

              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Validate subject</Button>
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
            <span className="text-[10px] font-medium text-foreground-muted">No subjects yet</span>
          </div>
          <div className="flex flex-1 flex-col justify-center">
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
          </div>
          <p className="mt-4 border-t border-border pt-3 text-[10px] leading-relaxed text-foreground-muted">
            Subjects keep documents, topics, and revisions in one place.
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
            <span className="text-[10px] font-medium text-foreground-muted">Upload not connected</span>
          </div>
          <div className="flex flex-1 flex-col justify-center pt-5">
            <UploadInterface
              disabled
              disabledHint="Saving files is not connected yet"
              onFileValidated={(file) =>
                toast({
                  variant: "success",
                  title: "File validated locally",
                  description: `${file.name} passed format and 25 MB size checks.`,
                })
              }
            />
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-foreground-muted">Recently added</p>
            <h3 className="mt-1 font-heading text-[15px] font-bold text-foreground">Documents</h3>
          </div>
          <span className="text-[10px] font-medium text-foreground-muted">Nothing processed yet</span>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-canvas/25 px-5 py-7 text-center sm:flex-row sm:gap-4 sm:px-6 sm:text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated text-teal">
            <FileStack aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-foreground">No documents yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-foreground-secondary">
              Validated files appear here with their processing status once uploads are connected.
            </p>
          </div>
        </div>
      </section>

      <p className="text-[10px] leading-relaxed text-foreground-muted">
        Library storage and document processing are not connected yet. Files are checked on this device only and are not uploaded.
      </p>
    </div>
  );
}
