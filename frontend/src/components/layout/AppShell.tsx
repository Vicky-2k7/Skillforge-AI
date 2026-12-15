import { useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-canvas text-foreground">
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-64">
        <TopNav onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main className="flex-1 px-3 py-4 sm:px-6 sm:py-5 xl:px-8">
          <div className="mx-auto w-full min-w-0 max-w-[1560px] animate-rise">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
