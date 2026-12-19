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
  LogOut,
  Settings,
  X,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAuth } from "@/app/auth";
import { BrandMark } from "@/components/brand/BrandMark";
import { useDocuments, useRevisionTasks } from "@/hooks/useWorkspaceStore";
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

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: documents } = useDocuments();
  const { data: tasks } = useRevisionTasks();
  const { status: authStatus, session, signOut } = useAuth();
  const today = todayKey();
  const dueRevisions = tasks.filter(
    (task) => task.status === "pending" && task.scheduled_for <= today,
  ).length;

  const countFor = (to: string): { value: number; tone?: "warning" } | null => {
    if (to === "/library" && documents.length > 0) return { value: documents.length };
    if (to === "/revision" && dueRevisions > 0) return { value: dueRevisions, tone: "warning" };
    return null;
  };

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10">
          <BrandMark label={null} className="h-[18px] w-[18px] text-foreground" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-heading text-[14px] font-bold leading-tight tracking-tight text-foreground">
            SkillForge AI
          </p>
          <p className="truncate font-mono text-[9px] uppercase tracking-[0.14em] text-foreground-muted">
            Learning workspace
          </p>
        </div>
      </div>

      <nav
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3 [scrollbar-width:thin]"
        aria-label="Primary navigation"
      >
        {GROUPS.map((group) => (
          <div key={group} className="space-y-0.5">
            <p className="px-2.5 pb-1 pt-1 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-foreground-muted">
              {group}
            </p>
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
              const Icon = item.icon;
              const count = countFor(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      isActive
                        ? "bg-primary/10 text-foreground before:absolute before:bottom-1.5 before:left-0 before:top-1.5 before:w-[2px] before:rounded-full before:bg-primary"
                        : "text-foreground-secondary hover:bg-elevated hover:text-foreground",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive
                            ? "text-primary-soft"
                            : "text-foreground-muted group-hover:text-foreground-secondary",
                        )}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {count ? (
                        <span
                          className={cn(
                            "rounded-full border px-1.5 py-px font-mono text-[9px] leading-4 tabular-nums",
                            count.tone === "warning"
                              ? "border-warning/30 bg-warning/10 text-warning"
                              : "border-border bg-elevated text-foreground-muted",
                          )}
                          aria-hidden="true"
                        >
                          {count.value}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-border p-2.5">
        {authStatus === "authenticated" && session ? (
          <>
            <div className="mb-2 rounded-lg border border-border bg-canvas/60 px-2.5 py-2">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
                Signed in
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-relaxed text-foreground-muted">
                {session.user.email ?? "Account session active"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                void signOut();
              }}
              className="flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[11.5px] font-medium text-foreground-secondary transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <LogOut aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
              <span>Sign out</span>
            </button>
          </>
        ) : (
          <>
            <div className="mb-2 rounded-lg border border-border bg-canvas/60 px-2.5 py-2">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
                Local workspace
              </p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-foreground-muted">
                {documents.length === 0
                  ? "No documents on this device yet."
                  : `${documents.length} document${documents.length === 1 ? "" : "s"} stored on this device.`}
              </p>
            </div>
            <NavLink
              to="/login"
              onClick={onNavigate}
              className="flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 text-[11.5px] font-medium text-foreground-secondary transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <LogIn aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
              <span>Sign in or create account</span>
            </NavLink>
          </>
        )}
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
              className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
