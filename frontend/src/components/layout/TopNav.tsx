import { CalendarClock, FolderUp, Menu } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/app/auth";
import { Button } from "@/components/ui/button";

const ROUTE_TITLES: Record<string, { title: string; subtitle: string; group: string }> = {
  "/dashboard": {
    title: "Dashboard",
    subtitle: "Live view of documents, notes and revisions on this device.",
    group: "Overview",
  },
  "/library": {
    title: "My Library",
    subtitle: "Document and knowledge library.",
    group: "Study",
  },
  "/studio": {
    title: "Learning Studio",
    subtitle: "Document analysis and study workspace.",
    group: "Study",
  },
  "/tutor": {
    title: "Socratic AI Tutor",
    subtitle: "Guided learning environment.",
    group: "Study",
  },
  "/quizzes": {
    title: "Adaptive Quizzes",
    subtitle: "Assessment workspace.",
    group: "Study",
  },
  "/analytics": {
    title: "Learning Analytics",
    subtitle: "Learning performance from recorded activity.",
    group: "Intelligence",
  },
  "/weaknesses": {
    title: "Weakness Detection",
    subtitle: "Knowledge diagnostics.",
    group: "Intelligence",
  },
  "/revision": {
    title: "Revision Planner",
    subtitle: "Recall and revision management.",
    group: "Intelligence",
  },
  "/settings": {
    title: "Profile & Settings",
    subtitle: "Personalization and preferences.",
    group: "Account",
  },
};

export function TopNav({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const { pathname } = useLocation();
  const { status: authStatus } = useAuth();
  const routeInfo = ROUTE_TITLES[pathname] ?? {
    title: "SkillForge AI",
    subtitle: "Your personal learning workspace.",
    group: "Workspace",
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-canvas/95 px-4 backdrop-blur-sm sm:px-6 xl:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 lg:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu aria-hidden="true" className="h-[18px] w-[18px]" />
        </Button>
        <div className="flex min-w-0 items-center gap-2.5">
          <p className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-foreground-muted sm:block">
            {routeInfo.group}
            <span className="px-1.5 text-border-strong">/</span>
            SkillForge
          </p>
          <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
          <h1 className="truncate font-heading text-[17px] font-bold leading-tight text-foreground">
            {routeInfo.title}
          </h1>
          <p className="hidden truncate text-[11px] text-foreground-muted lg:block">
            {routeInfo.subtitle}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="mr-1 hidden items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-foreground-muted md:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
          {authStatus === "authenticated" ? "Connected" : "Local data"}
        </span>
        <Button asChild variant="secondary" size="sm" className="hidden h-8 sm:inline-flex">
          <Link to="/revision" aria-label="Open revision planner">
            <CalendarClock aria-hidden="true" className="h-3.5 w-3.5 text-teal" />
            <span>Revisions</span>
          </Link>
        </Button>
        <Button asChild size="sm" className="h-8 px-2.5 sm:px-3">
          <Link to="/library" aria-label="Open My Library">
            <FolderUp aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">My Library</span>
            <span className="sm:hidden">Library</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
