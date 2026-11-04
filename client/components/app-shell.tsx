"use client";

import {
  Bell,
  BriefcaseBusiness,
  Building2,
  ChartColumn,
  CircleCheckBig,
  Clock3,
  FolderKanban,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import type { Project } from "@/lib/types";
import { LogoMark } from "./logo";
import { CreateItemModal, ITEMS_CHANGED } from "./project/work-items-tab";
import { cn } from "./ui";

type NavItem = { href: string; label: string; icon: LucideIcon; show?: (can: (p: string) => boolean, internal: boolean) => boolean };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Work",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/my-work", label: "My work", icon: CircleCheckBig },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/timesheets", label: "Timesheets", icon: Clock3, show: (_, internal) => internal },
      { href: "/deliverables", label: "Deliverables", icon: PackageCheck },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    title: "Organization",
    items: [
      { href: "/workspaces", label: "Workspaces", icon: BriefcaseBusiness, show: (_, internal) => internal },
      { href: "/clients", label: "Clients", icon: Building2, show: (_, internal) => internal },
      { href: "/templates", label: "Templates", icon: LayoutTemplate, show: (_, internal) => internal },
      { href: "/people", label: "People", icon: Users, show: (can) => can("user.view") },
      { href: "/teams", label: "Teams", icon: UsersRound, show: (can) => can("user.view") },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/reports", label: "Reports", icon: ChartColumn, show: (_, internal) => internal },
      { href: "/finance", label: "Finance", icon: Wallet, show: (can) => can("report.view.financial") || can("rate.view") },
      { href: "/audit", label: "Audit log", icon: ScrollText, show: (can) => can("org.audit.view") },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/admin/roles", label: "Roles & access", icon: ShieldCheck, show: (can) => can("role.view") },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

type Branding = { organization: { name: string; logoUrl?: string } | null; client: { name: string } | null };

function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent/90 to-accent/60 text-[12px] font-semibold text-white", className)}>{initials || "?"}</span>;
}

function UserMenu({ name, email, roles, onLogout }: { name: string; email: string; roles: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { theme, toggle } = useTheme();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const itemClass = "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-foreground/85 transition-colors hover:bg-surface-2 hover:text-foreground [&_svg]:size-4 [&_svg]:text-muted";

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-surface-2", open && "bg-surface-2")}>
        <Avatar name={name} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-xs text-muted">{roles || email}</span>
        </span>
      </button>
      {open && (
        <div className="animate-dialog absolute bottom-full left-0 z-50 mb-2 w-full min-w-56 rounded-xl border border-border bg-surface p-1.5 shadow-pop">
          <div className="px-2.5 pt-1.5 pb-2">
            <div className="truncate font-medium">{name}</div>
            <div className="truncate text-xs text-muted">{email}</div>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link href="/settings" onClick={() => setOpen(false)} className={itemClass}>
            <Settings /> Settings
          </Link>
          <button onClick={toggle} className={itemClass}>
            {theme === "dark" ? <Sun /> : <Moon />} {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <div className="my-1 h-px bg-border" />
          <button onClick={onLogout} className={cn(itemClass, "text-danger hover:text-danger [&_svg]:text-danger")}>
            <LogOut /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, loading, can, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState("");
  const [quickProject, setQuickProject] = useState<Project | null>(null);
  const [brand, setBrand] = useState<Branding | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { theme, toggle } = useTheme();
  const external = !!me?.user.isExternal;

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

  useEffect(() => {
    if (!me) return;
    api<Branding>("/reports/branding")
      .then(setBrand)
      .catch(() => {});
  }, [me]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      if (e.key === "/" || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const projectId = pathname.match(/^\/projects\/([a-f0-9]{24})/)?.[1];
    if (external || !projectId || quickProject) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      e.preventDefault();
      api<Project>(`/projects/${projectId}`)
        .then(setQuickProject)
        .catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname, external, quickProject]);

  if (loading || !me) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LogoMark className="size-9 animate-pulse" />
      </div>
    );
  }

  const internal = !me.user.isExternal;
  const orgName = brand?.organization?.name ?? "Marichi Orbit";
  const roles = me.bindings
    .map((b) => b.roleCode)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(" · ");

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[270px] shrink-0 flex-col border-r border-border bg-[#17232c] text-[#edf1ed] transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0",
          menuOpen ? "translate-x-0 shadow-pop" : "-translate-x-full",
        )}
      >
        <Link href="/dashboard" className="flex h-[72px] shrink-0 items-center gap-3 border-b border-white/10 px-6" title={orgName}>
          {brand?.organization?.logoUrl ? (
            <span role="img" aria-label={`${orgName} logo`} className="size-7 shrink-0 rounded-lg bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${JSON.stringify(brand.organization.logoUrl)})` }} />
          ) : (
            <LogoMark />
          )}
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[14px] font-semibold tracking-[-0.01em]">{orgName}</span>
            <span className="block truncate text-[11.5px] text-white/50">{external && brand?.client ? `${brand.client.name} portal` : "Orbit workspace"}</span>
          </span>
        </Link>

        <nav className="flex-1 space-y-7 overflow-y-auto px-4 pt-6 pb-4">
          {sections.map((section) => {
            const items = section.items.filter((i) => !i.show || i.show(can, internal));
            if (!items.length) return null;
            return (
              <div key={section.title}>
                <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{section.title}</div>
                <div className="space-y-px">
                  {items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "group flex h-10 items-center gap-3 rounded-md px-3 transition-colors",
                          active ? "bg-white/10 font-medium text-white shadow-xs" : "text-white/60 hover:bg-white/[0.07] hover:text-white",
                        )}
                      >
                        <Icon className={cn("size-[17px] shrink-0", active ? "text-[#e47a4d]" : "text-white/45 group-hover:text-white/80")} strokeWidth={1.85} />
                        <span className="truncate">{item.label}</span>
                        {item.href === "/notifications" && unread > 0 && (
                          <span className="ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10.5px] font-semibold text-accent-foreground tabular-nums">{unread > 99 ? "99+" : unread}</span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4">
          <UserMenu name={me.user.name} email={me.user.email} roles={roles} onLogout={logout} />
        </div>
      </aside>

      {menuOpen && <div className="animate-overlay fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setMenuPath(null)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[72px] items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md md:px-10">
          <button className="-ml-1 flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-foreground md:hidden" onClick={() => setMenuPath(pathname)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <form
            className="relative max-w-lg flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(search.trim())}`);
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects, tasks, files…"
              className="h-10 w-full rounded-md border border-border bg-surface pr-12 pl-10 shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted/80 hover:border-border-strong focus:border-accent focus:ring-[3px] focus:ring-ring"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border bg-surface-2 px-1.5 font-mono text-[10.5px] text-muted sm:block">/</kbd>
          </form>
          <div className="ml-auto flex items-center gap-1">
            {external && brand?.client && (
              <span className="mr-2 hidden max-w-48 truncate rounded-md border border-border bg-surface px-2 py-1 text-xs text-muted sm:inline" title={`${brand.client.name} · client portal of ${brand.organization?.name ?? ""}`}>
                {brand.client.name}
              </span>
            )}
            <button onClick={toggle} className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground" title={theme === "dark" ? "Light mode" : "Dark mode"} aria-label="Toggle theme">
              {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
            </button>
            <Link href="/notifications" className="relative flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground" title="Notifications">
              <Bell className="size-[18px]" />
              {unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-accent ring-2 ring-background" />}
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-7 md:px-10 md:py-10">{children}</main>
      </div>
      {quickProject && (
        <CreateItemModal
          project={quickProject}
          onClose={() => setQuickProject(null)}
          onCreated={() => {
            setQuickProject(null);
            window.dispatchEvent(new Event(ITEMS_CHANGED));
          }}
        />
      )}
    </div>
  );
}
