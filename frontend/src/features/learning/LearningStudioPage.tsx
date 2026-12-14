import { useState } from "react";
import { BookOpen, FileText, Layers3, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/common/StateViews";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ExplanationDepth } from "@/types/domain";

const DEPTH_OPTIONS: Array<{ value: ExplanationDepth; label: string }> = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "exam_focused", label: "Exam focus" },
];

const LESSON_SECTIONS = [
  { label: "Core intuition", detail: "The idea explained in plain terms." },
  { label: "Key principles", detail: "Definitions and rules that hold the topic together." },
  { label: "Worked examples", detail: "Guided steps with page references." },
  { label: "Takeaways", detail: "A short summary you can review later." },
] as const;

export function LearningStudioPage() {
  const [depth, setDepth] = useState<ExplanationDepth>("intermediate");

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-5 xl:flex-row xl:items-end">
        <div className="max-w-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-teal">Source-grounded study</p>
          <h2 className="mt-1.5 font-heading text-xl font-bold tracking-tight text-foreground">Bring a concept into focus</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-foreground-secondary">
            Read from your material, then shape an explanation at the depth that suits your study session.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">Explanation depth</p>
          <Tabs value={depth} onValueChange={(value) => setDepth(value as ExplanationDepth)}>
            <TabsList aria-label="Explanation depth">
              {DEPTH_OPTIONS.map((option) => (
                <TabsTrigger key={option.value} value={option.value}>
                  {option.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(320px,0.94fr)_minmax(390px,1.06fr)]">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex min-h-[68px] items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-elevated text-foreground-secondary">
                <FileText aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Source reader</h3>
                <p className="mt-0.5 text-[10px] text-foreground-muted">Your material stays in view</p>
              </div>
            </div>
            <span className="text-[10px] font-medium text-foreground-muted">No document open</span>
          </header>
          <div className="flex flex-1 flex-col justify-center p-5 sm:p-6">
            <EmptyState
              className="min-h-0 border-0 bg-transparent px-3 py-8"
              icon={<FileText className="h-5 w-5" />}
              title="No source selected"
              description="Choose a processed document from your library to read alongside a lesson."
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link to="/library">Browse My Library</Link>
                </Button>
              }
            />
          </div>
          <footer className="flex items-center gap-2 border-t border-border px-5 py-3 text-[10px] text-foreground-muted sm:px-6">
            <Layers3 aria-hidden="true" className="h-3.5 w-3.5" />
            Page citations will link back to this reader.
          </footer>
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <header className="flex min-h-[68px] items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary-soft">
                <BookOpen aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">Lesson workspace</h3>
                <p className="mt-0.5 text-[10px] text-foreground-muted">{depth.replace("_", " ")} explanation</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-foreground-muted">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-primary-soft" />
              Grounded in your sources
            </span>
          </header>
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-5 sm:p-6">
            <EmptyState
              className="w-full min-h-0 border-0 bg-transparent px-3 py-4"
              icon={<BookOpen className="h-5 w-5" />}
              title="No lesson generated"
              description="Select a processed document and topic to build an explanation with intuition, examples, and page references."
            />
            <div className="w-full max-w-sm rounded-xl border border-border bg-canvas/35 p-4 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-foreground-muted">
                A lesson will include
              </p>
              <ol className="mt-3 space-y-2.5">
                {LESSON_SECTIONS.map((section, index) => (
                  <li key={section.label} className="flex gap-2.5">
                    <span className="mt-0.5 font-mono text-[10px] text-foreground-muted">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-foreground-secondary">{section.label}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-muted">{section.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <footer className="border-t border-border px-5 py-3 text-[10px] text-foreground-muted sm:px-6">
            Lesson content appears only when a source is ready.
          </footer>
        </div>
      </section>
    </div>
  );
}
