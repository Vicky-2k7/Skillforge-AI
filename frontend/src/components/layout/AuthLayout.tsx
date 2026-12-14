import { ArrowLeft, BookOpen } from "lucide-react";
import { Link, Outlet } from "react-router-dom";
import { BrandMark } from "@/components/brand/BrandMark";

const principles = [
  "Learn from the material you already trust.",
  "Practice reasoning before looking for answers.",
  "Build retention through steady, measured review.",
];

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas px-4 py-5 text-foreground sm:px-6 sm:py-7">
      <div className="mx-auto flex w-full max-w-6xl flex-1 items-center">
        <div className="grid w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-panel lg:min-h-[680px] lg:grid-cols-[1.03fr_0.97fr]">
          <aside className="relative hidden flex-col justify-between border-r border-border bg-canvas p-10 lg:flex xl:p-14">
            <div>
              <div className="inline-flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
                  <BrandMark label={null} className="h-[22px] w-[22px] text-foreground" />
                </div>
                <div>
                  <p className="font-heading text-sm font-bold text-foreground">SkillForge AI</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground-muted">
                    Personal learning workspace
                  </p>
                </div>
              </div>

              <div className="mt-24 max-w-md">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft">
                  Study with purpose
                </p>
                <h1 className="mt-4 font-heading text-4xl font-bold leading-[1.13] tracking-[-0.04em] text-foreground xl:text-[44px]">
                  Don&apos;t just study.
                  <br />
                  <span className="text-primary-soft">Understand.</span>
                </h1>
                <p className="mt-5 max-w-sm text-sm leading-7 text-foreground-secondary">
                  A calmer way to turn course material into understanding that lasts.
                </p>
              </div>
            </div>

            <div className="space-y-4 border-t border-border pt-6">
              {principles.map((principle, index) => (
                <div key={principle} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border-strong text-[10px] font-semibold text-foreground-muted">
                    {index + 1}
                  </span>
                  <p className="text-xs leading-5 text-foreground-secondary">{principle}</p>
                </div>
              ))}
            </div>
          </aside>

          <section className="flex flex-col justify-between p-5 sm:p-8 lg:p-10 xl:p-14">
            <header className="flex items-center justify-between gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-md text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Back to workspace
              </Link>
              <div className="flex items-center gap-2 lg:hidden">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/20 bg-primary/10">
                  <BrandMark label={null} className="h-4 w-4 text-foreground" />
                </div>
                <span className="font-heading text-xs font-bold">SkillForge AI</span>
              </div>
            </header>

            <main className="mx-auto my-9 w-full max-w-[410px] lg:my-12">
              <Outlet />
            </main>

            <footer className="flex items-center justify-between gap-3 border-t border-border pt-5 text-[11px] text-foreground-muted">
              <span>Learn at your own pace.</span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
                Built around understanding
              </span>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
}
