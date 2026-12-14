import { CalendarClock, FolderUp, Menu } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";

const ROUTE_TITLES: Record<string, { title: string; subtitle: string; group: string }> = {
  "/dashboard": {
    title: "Dashboard",
    subtitle: "A clear view of your learning rhythm and next steps.",
    group: "Overview",
  },
  "/library": {
    title: "My Library",
    subtitle: "Keep course materials organized and ready to study.",
    group: "Study",
  },
  "/studio": {
    title: "Learning Studio",
    subtitle: "Read, reflect, and build understanding from your sources.",
    group: "Study",
  },
  "/tutor": {
    title: "Socratic AI Tutor",
    subtitle: "Work through ideas with guided questions and hints.",
    group: "Study",
  },
  "/quizzes": {
    title: "Adaptive Quizzes",
    subtitle: "Check recall and apply what you have learned.",
    group: "Study",
  },
  "/analytics": {
    title: "Learning Analytics",
    subtitle: "See progress measured from your recorded study activity.",
    group: "Insights",
  },
  "/weaknesses": {
    title: "Weakness Detection",
    subtitle: "Find the concepts that need another pass.",
    group: "Insights",
  },
  "/revision": {
    title: "Revision Planner",
    subtitle: "Keep important ideas in reach with spaced review.",
    group: "Insights",
  },
  "/settings": {
    title: "Profile & Settings",
    subtitle: "Shape the way your study workspace supports you.",
    group: "Account",
  },
};

export function TopNav({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const { pathname } = useLocation();
  const routeInfo = ROUTE_TITLES[pathname] ?? {
    title: "SkillForge AI",
    subtitle: "Your personal learning workspace.",
    group: "Workspace",
  };

  return (
    <header className="sticky top-0 z-20 flex min-h-[76px] items-center justify-between gap-4 border-b border-border bg-canvas/95 px-4 sm:px-7 xl:px-10">
      <div className="flex min-w-0 items-center gap-3.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 lg:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu aria-hidden="true" className="h-[18px] w-[18px]" />
        </Button>
        <div className="min-w-0">
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-foreground-muted">
            {routeInfo.group} <span className="px-1.5 text-border-strong">/</span> SkillForge
          </p>
          <div className="flex min-w-0 items-baseline gap-3">
            <h1 className="truncate font-heading text-[19px] font-bold leading-tight text-foreground sm:text-[21px]">
              {routeInfo.title}
            </h1>
            <p className="hidden max-w-[460px] truncate text-xs text-foreground-muted xl:block">
              {routeInfo.subtitle}
            </p>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button asChild variant="secondary" size="sm" className="hidden sm:inline-flex">
          <Link to="/revision" aria-label="Open revision planner">
            <CalendarClock aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
            <span>Revisions</span>
          </Link>
        </Button>
        <Button asChild size="sm" className="h-9 px-3 sm:px-3.5">
          <Link to="/library" aria-label="Open My Library">
            <FolderUp aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">My Library</span>
            <span className="sm:hidden">Library</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
