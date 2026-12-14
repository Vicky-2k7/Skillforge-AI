import { useEffect } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  CalendarClock,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogIn,
  Settings,
  X,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { BrandMark } from "@/components/brand/BrandMark";
import { cn } from "@/utils/cn";

export interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  group: "Study" | "Intelligence" | "Account";
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, group: "Study" },
  { label: "My Library", to: "/library", icon: FolderKanban, group: "Study" },
  { label: "Learning Studio", to: "/studio", icon: BookOpen, group: "Study" },
  { label: "Socratic AI Tutor", to: "/tutor", icon: Bot, group: "Study" },
  { label: "Adaptive Quizzes", to: "/quizzes", icon: ListChecks, group: "Study" },
  { label: "Learning Analytics", to: "/analytics", icon: BarChart3, group: "Intelligence" },
  { label: "Weakness Detection", to: "/weaknesses", icon: AlertTriangle, group: "Intelligence" },
  { label: "Revision Planner", to: "/revision", icon: CalendarClock, group: "Intelligence" },
  { label: "Profile & Settings", to: "/settings", icon: Settings, group: "Account" },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const GROUPS: Array<NavItem["group"]> = ["Study", "Intelligence", "Account"];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
          <BrandMark label={null} className="h-[22px] w-[22px] text-foreground" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-heading text-[15px] font-bold tracking-tight text-foreground">
            SkillForge AI
          </p>
          <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground-muted">
            Learning workspace
          </p>
        </div>
      </div>

      <nav
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4 [scrollbar-width:thin]"
        aria-label="Primary navigation"
      >
        {GROUPS.map((group) => (
          <div key={group} className="space-y-1.5">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground-muted">
              {group}
            </p>
            <div className="space-y-1">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex min-h-9 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "bg-primary/10 text-foreground before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[2px] before:rounded-full before:bg-primary"
                          : "text-foreground-secondary hover:bg-elevated hover:text-foreground",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          aria-hidden="true"
                          className={cn(
                            "h-[17px] w-[17px] shrink-0 transition-colors",
                            isActive ? "text-primary-soft" : "text-foreground-muted group-hover:text-foreground-secondary",
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="mx-3 mb-3 hidden shrink-0 rounded-xl border border-border bg-canvas/70 px-3 py-2.5 [@media(max-height:760px)]:hidden sm:block">
        <p className="font-heading text-xs font-semibold text-foreground">Learn with intention</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-foreground-muted">
          Build understanding one concept at a time.
        </p>
      </div>

      <div className="shrink-0 border-t border-border p-2.5">
        <NavLink
          to="/login"
          onClick={onNavigate}
          className="flex min-h-9 items-center gap-3 rounded-lg px-3 text-[12px] font-medium text-foreground-secondary transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <LogIn aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <span>Sign in or create account</span>
        </NavLink>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseMobile();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="fixed inset-0 cursor-default bg-black/65 backdrop-blur-[2px]"
          />
          <div className="relative z-10 flex w-[min(84vw,300px)] flex-col border-r border-border bg-surface shadow-panel">
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={onCloseMobile} />
          </div>
        </div>
      ) : null}
    </>
  );
}
