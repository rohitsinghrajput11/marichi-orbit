"use client";

import { QuickAdd } from "@/components/quick-add";
import { ToastContainer } from "@/components/ui";
import { registerWorker } from "@/lib/push";
import { FileSignature, CalendarOff, Activity, Bell, BriefcaseBusiness, Building2, CheckCircle2, ChevronDown, Clock3, FolderKanban, Gauge, Home, LayoutTemplate, LogOut, Menu, MessageSquare, Moon, PackageCheck, Plus, ScrollText, Search, Settings, ShieldCheck, Sparkles, Sun, Users, UsersRound, Wallet, X, Trash2, Zap, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useCallback, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import type { Project } from "@/lib/types";
import { LogoMark } from "./logo";
import { CreateItemModal, ITEMS_CHANGED } from "./project/work-items-tab";
import { cn } from "./ui";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  show?: (can: (p: string) => boolean, internal: boolean) => boolean;
};

const PROJECT_DOT_COLORS = [
  "bg-rose-500",
  "bg-blue-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-purple-500",
  "bg-teal-500",
  "bg-indigo-500",
];

function projectColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
  }
  return PROJECT_DOT_COLORS[Math.abs(hash) % PROJECT_DOT_COLORS.length];
}

type Branding = {
  organization: { name: string; logoUrl?: string } | null;
  client: { name: string } | null;
};

function UserAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#f06a6a] to-[#ff9478] text-[11px] font-semibold text-white shadow-xs select-none",
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}

function UserMenu({
  name,
  email,
  roles,
  onLogout,
}: {
  name: string;
  email: string;
  roles: string;
  onLogout: () => void;
}) {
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

  const itemClass =
    "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-white/10 dark:hover:bg-white/5",
          open && "bg-white/10 dark:bg-white/5",
        )}
      >
        <UserAvatar name={name} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-xs font-medium text-white">{name}</span>
          <span className="block truncate text-[11px] text-white/50">{roles || email}</span>
        </span>
        <ChevronDown className="size-3.5 text-white/40" />
      </button>
      {open && (
        <div className="animate-dialog absolute bottom-full left-0 z-50 mb-2 w-full min-w-56 rounded-xl border border-border bg-surface p-1.5 shadow-pop">
          <div className="px-3 pt-2 pb-2">
            <div className="truncate text-xs font-semibold text-foreground">{name}</div>
            <div className="truncate text-[11px] text-muted">{email}</div>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link href="/settings" onClick={() => setOpen(false)} className={itemClass}>
            <Settings /> Settings
          </Link>
          <button onClick={toggle} className={itemClass}>
            {theme === "dark" ? <Sun /> : <Moon />} {theme === "dark" ? "Light appearance" : "Dark appearance"}
          </button>
          <div className="my-1 h-px bg-border" />
          <button onClick={onLogout} className={cn(itemClass, "text-danger hover:text-danger hover:bg-danger/10 [&_svg]:text-danger")}>
            <LogOut /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

type ChatToast = { from: string; text: string; conversationId: string; id: number };

function ChatToastBanner({ toast, onDismiss }: { toast: ChatToast; onDismiss: () => void }) {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(onDismiss, 6000);
    return () => clearTimeout(t);
  }, [onDismiss]);
  return (
    <div className="animate-rise pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-pop">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#f06a6a]/10">
        <MessageSquare className="size-4 text-[#f06a6a]" />
      </span>
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => { router.push("/chat"); onDismiss(); }}
      >
        <div className="text-[12.5px] font-semibold text-foreground truncate">{toast.from}</div>
        <div className="mt-0.5 text-xs text-muted line-clamp-2">{toast.text || "Sent you a message"}</div>
      </button>
      <button type="button" onClick={onDismiss} className="shrink-0 text-muted hover:text-foreground transition-colors">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, loading, can, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setMobileMenuOpen(false);
  }
  const [unread, setUnread] = useState(0);
  const [chatUnread, setChatUnread] = useState(0);
  const [chatToasts, setChatToasts] = useState<ChatToast[]>([]);
  const chatToastIdRef = useRef(0);
  const prevChatUnreadRef = useRef<number | null>(null);
  const dismissToast = useCallback((id: number) => setChatToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const [search, setSearch] = useState("");
  const [quickProject, setQuickProject] = useState<Project | null>(null);
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [brand, setBrand] = useState<Branding | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { theme, toggle } = useTheme();
  const external = !!me?.user.isExternal;

  useEffect(() => {
    if (!loading && !me) router.replace("/login");
  }, [loading, me, router]);

  useEffect(() => {
    if (me && !me.user.isExternal) registerWorker();
  }, [me]);

  useEffect(() => {
    if (!me) return;
    const load = () =>
      api<{ unread: number }>("/notifications", { query: { limit: 1 } })
        .then((r) => setUnread(r.unread))
        .catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    window.addEventListener("notification-read", load);
    window.addEventListener("notification-trashed", load);
    return () => {
      clearInterval(id);
      window.removeEventListener("notification-read", load);
      window.removeEventListener("notification-trashed", load);
    };
  }, [me]);

  useEffect(() => {
    if (!me || me.user.isExternal) return;
    const load = () =>
      api<{ unread: number; latest: { from: string; text: string; conversationId: string } | null }>("/chat/unread")
        .then((r) => {
          setChatUnread(r.unread);
          const prev = prevChatUnreadRef.current;
          prevChatUnreadRef.current = r.unread;
          if (prev !== null && r.unread > prev && r.latest && !window.location.pathname.startsWith("/chat")) {
            const id = ++chatToastIdRef.current;
            setChatToasts((ts) => [...ts.slice(-2), { ...r.latest!, id }]);
          }
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [me]);

  useEffect(() => {
    if (!me) return;
    api<Branding>("/reports/branding")
      .then(setBrand)
      .catch(() => {});
  }, [me]);

  useEffect(() => {
    if (!me) return;
    api<{ items: Project[] }>("/projects", { query: { limit: me.user.isExternal ? 20 : 6 } })
      .then((res) => {
        let items = res.items ?? [];
        if (me.user.isExternal) items = items.filter((p) => p.status !== "cancelled").slice(0, 6);
        setProjectsList(items);
      })
      .catch(() => {});
  }, [me, pathname]);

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

  const currentProjectId = pathname.match(/^\/projects\/([a-f0-9]{24})/)?.[1];
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  useEffect(() => {
    if (external) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "q" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      e.preventDefault();
      setQuickAddOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [external]);

  const handleOpenCreateTask = () => {
    setCreateMenuOpen(false);
    const targetId = currentProjectId;
    if (targetId) {
      api<Project>(`/projects/${targetId}`)
        .then(setQuickProject)
        .catch(() => router.push("/projects"));
    } else {
      router.push("/projects");
    }
  };

  useEffect(() => {
    if (external || !currentProjectId || quickProject) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      e.preventDefault();
      api<Project>(`/projects/${currentProjectId}`)
        .then(setQuickProject)
        .catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentProjectId, external, quickProject]);

  // Click outside create menu
  useEffect(() => {
    if (!createMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!createMenuRef.current?.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [createMenuOpen]);

  if (loading || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <LogoMark className="size-10 animate-pulse" />
          <span className="text-xs font-medium text-muted">Loading workspace…</span>
        </div>
      </div>
    );
  }

  const internal = !me.user.isExternal;
  const orgName = brand?.organization?.name ?? "Marichi Orbit";
  const roles = me.bindings
    .map((b) => b.roleCode)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(" · ");

  const primaryNavItems: NavItem[] = [
    { href: "/dashboard", label: "Home", icon: Home, show: (_, int) => int },
    { href: "/portal", label: "My portal", icon: Home, show: (_, int) => !int },
    { href: "/my-work", label: "My tasks", icon: CheckCircle2 },
    { href: "/notifications", label: "Inbox", icon: Bell, badge: unread },
    { href: "/chat", label: "Chat", icon: MessageSquare, badge: chatUnread, show: (_, int) => int },
    { href: "/projects", label: "Projects", icon: FolderKanban },
    { href: "/deliverables", label: "Deliverables", icon: PackageCheck },
    { href: "/timesheets", label: "Timesheets", icon: Clock3, show: (_, int) => int },
  ];

  const adminNavItems: NavItem[] = [
    { href: "/admin", label: "Admin overview", icon: Gauge, show: (c) => c("user.view") },
    { href: "/workspaces", label: "Workspaces", icon: BriefcaseBusiness, show: (_, int) => int },
    { href: "/clients", label: "Clients", icon: Building2, show: (_, int) => int },
    { href: "/proposals", label: "Proposals", icon: FileSignature, show: (_, int) => int },
    { href: "/templates", label: "Templates", icon: LayoutTemplate, show: (_, int) => int },
    { href: "/people", label: "People", icon: Users, show: (c) => c("user.view") },
    { href: "/teams", label: "Teams", icon: UsersRound, show: (c) => c("user.view") },
    { href: "/workload", label: "Workload", icon: Gauge, show: (_, int) => int },
    { href: "/leave", label: "Leave", icon: CalendarOff, show: (_, int) => int },
    { href: "/reports", label: "Reports", icon: Sparkles, show: (_, int) => int },
    { href: "/finance", label: "Finance", icon: Wallet, show: (c) => c("report.view.financial") || c("rate.view") },
    { href: "/admin/activity", label: "Activity", icon: Activity, show: (c) => c("org.audit.view") },
    { href: "/audit", label: "Audit log", icon: ScrollText, show: (c) => c("org.audit.view") },
    { href: "/trash", label: "Trash", icon: Trash2, show: (_, int) => int },
    { href: "/admin/roles", label: "Roles & permissions", icon: ShieldCheck, show: (c) => c("role.view") },
  ];

  const visibleAdminItems = adminNavItems.filter((i) => !i.show || i.show(can, internal));

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Asana Iconic Dark Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[244px] shrink-0 flex-col overflow-hidden bg-obsidian text-[#f4f5f6] select-none transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 border-r border-white/[0.06]",
          mobileMenuOpen ? "translate-x-0 shadow-pop" : "-translate-x-full",
        )}
      >
        <div className="hero-glow pointer-events-none absolute -top-32 -left-20 size-[340px] opacity-70" />
        <div className="dot-grid-dark pointer-events-none absolute inset-x-0 top-0 h-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative flex h-15 shrink-0 items-center justify-between px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 truncate" title={orgName}>
            {brand?.organization?.logoUrl ? (
              <span
                role="img"
                aria-label={`${orgName} logo`}
                className="size-6 shrink-0 rounded-md bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: `url(${JSON.stringify(brand.organization.logoUrl)})` }}
              />
            ) : (
              <LogoMark className="size-6" />
            )}
            <div className="min-w-0">
              <span className="block truncate text-[14.5px] font-bold text-white tracking-tight">{orgName}</span>
              <span className="block truncate text-[10.5px] text-white/50">{external && brand?.client ? `${brand.client.name} portal` : "Orbit"}</span>
            </div>
          </Link>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="flex size-7 items-center justify-center rounded text-white/60 hover:bg-white/10 hover:text-white md:hidden"
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Asana Iconic "+ Create" Pill Button */}
        {internal && (
          <div className="relative px-3 pt-2 pb-1" ref={createMenuRef}>
            <button
              onClick={() => setCreateMenuOpen(!createMenuOpen)}
              className="group flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-[13px] font-semibold text-[#151617] shadow-[0_6px_20px_-6px_rgba(240,106,106,0.45)] transition-all hover:-translate-y-px hover:bg-white/95 active:translate-y-0 active:scale-[0.99]"
            >
              <span className="flex size-4.5 items-center justify-center rounded-full bg-[#f06a6a] text-white">
                <Plus className="size-3.5 stroke-[2.5]" />
              </span>
              <span>Create</span>
              <ChevronDown className="size-3 text-[#1e1f21]/60 transition-transform group-hover:text-[#1e1f21]" />
            </button>

            {createMenuOpen && (
              <div className="animate-dialog absolute left-3 right-3 top-14 z-50 rounded-xl border border-border bg-surface p-1 shadow-pop text-foreground">
                <button
                  onClick={handleOpenCreateTask}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-surface-2 transition-colors"
                >
                  <CheckCircle2 className="size-4 text-[#f06a6a]" />
                  <span>Task</span>
                  <kbd className="ml-auto text-[10px] text-muted">C</kbd>
                </button>
                <Link
                  href="/projects"
                  onClick={() => setCreateMenuOpen(false)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-surface-2 transition-colors"
                >
                  <FolderKanban className="size-4 text-blue-500" />
                  <span>Project</span>
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Navigation List */}
        <nav className="relative flex-1 space-y-6 overflow-y-auto px-2.5 py-3 [scrollbar-width:thin]">
          {/* Primary Asana links */}
          <div className="space-y-0.5">
            {primaryNavItems
              .filter((i) => !i.show || i.show(can, internal))
              .map((item) => {
                const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group relative flex h-9 items-center gap-2.5 rounded-full px-3 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-white/[0.11] font-semibold text-white"
                        : "text-white/65 hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    <Icon
                      className={cn("size-4 shrink-0 transition-colors", active ? "text-[#f06a6a]" : "text-white/60 group-hover:text-white")}
                      strokeWidth={1.9}
                    />
                    <span className="truncate">{item.label}</span>
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f06a6a] px-1 text-[10px] font-bold text-white tabular-nums">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
          </div>

          {/* Asana Projects Section with colored dots */}
          {projectsList.length > 0 && (
            <div>
              <div className="flex items-center justify-between px-3 pb-1.5 text-[10.5px] font-bold text-white/40 uppercase tracking-[0.12em]">
                <span>Projects</span>
                <Link href="/projects" className="text-white/40 hover:text-white text-[11px] lowercase tracking-normal">
                  view all
                </Link>
              </div>
              <div className="space-y-0.5">
                {projectsList.map((p) => {
                  const active = pathname.startsWith(`/projects/${p._id}`);
                  return (
                    <Link
                      key={p._id}
                      href={`/projects/${p._id}`}
                      className={cn(
                        "group flex h-8 items-center gap-2.5 rounded-full px-3 text-[12.5px] transition-colors",
                        active ? "bg-white/[0.11] font-semibold text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white",
                      )}
                      title={p.name}
                    >
                      <span className={cn("size-2 rounded-full shrink-0", projectColor(p._id))} />
                      <span className="truncate">{p.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Admin / Organization items */}
          {visibleAdminItems.length > 0 && (
            <div>
              <div className="px-3 pb-1.5 text-[10.5px] font-bold text-white/40 uppercase tracking-[0.12em]">Workspace</div>
              <div className="space-y-0.5">
                {visibleAdminItems.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "group flex h-8 items-center gap-2.5 rounded-full px-3 text-[12.5px] transition-colors",
                        active ? "bg-white/[0.11] font-semibold text-white" : "text-white/60 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <Icon className={cn("size-3.5 shrink-0", active ? "text-[#f06a6a]" : "text-white/50 group-hover:text-white")} strokeWidth={1.8} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Sidebar Footer / User Profile */}
        <div className="relative shrink-0 border-t border-white/[0.07] p-2.5">
          <UserMenu name={me.user.name} email={me.user.email} roles={roles} onLogout={logout} />
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div className="animate-overlay fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        {/* Asana Top Bar */}
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-xl md:px-10">
          <div className="flex items-center gap-3">
            <button
              className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground md:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-4.5" />
            </button>
            <span className="hidden text-[13px] font-semibold text-foreground lg:inline">
              {[...primaryNavItems, ...adminNavItems].find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`))?.label ?? pathname.split("/")[1]?.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase())}
            </span>
          </div>

          {/* Asana Global Search Pill */}
          <form
            className="relative max-w-md flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(search.trim())}`);
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, projects, files…"
              className="h-9.5 w-full rounded-full border border-border bg-surface pr-10 pl-9 text-[13px] shadow-xs outline-none transition-all placeholder:text-muted/70 hover:border-border-strong focus:border-accent focus:ring-4 focus:ring-ring"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted sm:block">
              /
            </kbd>
          </form>

          {/* Header Right Actions */}
          <div className="flex items-center gap-1.5">
            {!external && (
              <button
                onClick={() => setQuickAddOpen(true)}
                className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground shadow-xs transition-colors hover:border-accent hover:text-accent sm:flex"
                title="Quick add a task (Q)"
              >
                <Zap className="size-3.5 text-accent" /> Quick add
                <kbd className="rounded border border-border px-1 font-mono text-[10px] text-muted">Q</kbd>
              </button>
            )}
            {external && brand?.client && (
              <span className="mr-1 hidden max-w-44 truncate rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-muted sm:inline">
                {brand.client.name}
              </span>
            )}
            <button
              onClick={toggle}
              className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              title={theme === "dark" ? "Light appearance" : "Dark appearance"}
              aria-label="Toggle appearance"
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <Link
              href="/notifications"
              className="relative flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              title="Notifications"
            >
              <Bell className="size-4" />
              {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-[#f06a6a] ring-2 ring-surface" />}
            </Link>
            <div className="ml-1 pl-1 border-l border-border hidden sm:flex items-center">
              <UserAvatar name={me.user.name} className="size-7" />
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-7 md:px-10 md:py-10">{children}</main>
      </div>

      {!external && <QuickAdd open={quickAddOpen} onClose={() => setQuickAddOpen(false)} projectId={currentProjectId} />}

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

      {chatToasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2">
          {chatToasts.map((t) => (
            <ChatToastBanner key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
          ))}
        </div>
      )}
      <ToastContainer />
    </div>
  );
}
