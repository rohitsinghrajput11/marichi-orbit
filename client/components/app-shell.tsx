"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { cn } from "./ui";

type NavItem = { href: string; label: string; icon: string; show?: (can: (p: string) => boolean, internal: boolean) => boolean };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Work",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "▦" },
      { href: "/my-work", label: "My work", icon: "✓" },
      { href: "/projects", label: "Projects", icon: "◫" },
      { href: "/timesheets", label: "Timesheets", icon: "◷", show: (_, internal) => internal },
      { href: "/deliverables", label: "Deliverables", icon: "⬚" },
      { href: "/notifications", label: "Notifications", icon: "◔" },
    ],
  },
  {
    title: "Organization",
    items: [
      { href: "/workspaces", label: "Workspaces", icon: "▤", show: (_, internal) => internal },
      { href: "/clients", label: "Clients", icon: "◎", show: (_, internal) => internal },
      { href: "/templates", label: "Templates", icon: "⧉", show: (_, internal) => internal },
      { href: "/people", label: "People", icon: "☺", show: (can) => can("user.view") },
      { href: "/teams", label: "Teams", icon: "⚇", show: (can) => can("user.view") },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/reports", label: "Reports", icon: "▥", show: (_, internal) => internal },
      { href: "/finance", label: "Finance", icon: "¤", show: (can) => can("report.view.financial") || can("rate.view") },
      { href: "/audit", label: "Audit log", icon: "≣", show: (can) => can("org.audit.view") },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/admin/roles", label: "Roles & access", icon: "⚿", show: (can) => can("role.view") },
      { href: "/settings", label: "Settings", icon: "⚙" },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { me, loading, can, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login");
  }, [loading, me, router]);

  useEffect(() => {
    if (!me) return;
    const load = () =>
      api<{ unread: number }>("/notifications", { query: { limit: 1 } })
        .then((r) => setUnread(r.unread))
        .catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [me, pathname]);

  useEffect(() => setMenuOpen(false), [pathname]);

  if (loading || !me) return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;

  const internal = !me.user.isExternal;

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-60 shrink-0 overflow-y-auto border-r bg-surface transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0",
          menuOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <Link href="/dashboard" className="flex h-14 items-center gap-2 border-b px-5 font-semibold">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">◉</span>
          Marichi Orbit
        </Link>
        <nav className="space-y-5 p-3">
          {sections.map((section) => {
            const items = section.items.filter((i) => !i.show || i.show(can, internal));
            if (!items.length) return null;
            return (
              <div key={section.title}>
                <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{section.title}</div>
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2 py-1.5",
                        active ? "bg-primary/10 font-medium text-primary" : "text-foreground/80 hover:bg-surface-2",
                      )}
                    >
                      <span className="w-4 text-center text-muted">{item.icon}</span>
                      {item.label}
                      {item.href === "/notifications" && unread > 0 && (
                        <span className="ml-auto rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{unread}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setMenuOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-surface/90 px-4 backdrop-blur">
          <button className="text-lg md:hidden" onClick={() => setMenuOpen(true)}>
            ☰
          </button>
          <form
            className="max-w-md flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(search.trim())}`);
            }}
          >
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects, tasks, files…"
              className="h-9 w-full rounded-md border bg-surface-2 px-3 outline-none focus:ring-2 focus:ring-primary/40"
            />
          </form>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/notifications" className="relative rounded-md p-1.5 hover:bg-surface-2" title="Notifications">
              ◔
              {unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-danger" />}
            </Link>
            <Link href="/settings" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 font-medium text-primary">
                {me.user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block font-medium">{me.user.name}</span>
                <span className="block text-xs text-muted">{me.bindings.map((b) => b.roleCode).filter((v, i, a) => a.indexOf(v) === i).join(", ")}</span>
              </span>
            </Link>
            <button onClick={logout} className="rounded-md px-2 py-1 text-muted hover:bg-surface-2 hover:text-foreground cursor-pointer">
              Log out
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
