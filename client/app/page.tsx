"use client";

import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Globe,
  Layers,
  Lock,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/components/ui";

const TABS = [
  {
    id: "agentic",
    label: "Agentic Work Management",
    tagline: "Agentic Work Management",
    description:
      "Agentic Work Management brings together AI Teammates, AI Studio, Orbit Dash, and MCP and AI Connectors — so your team and your agents run critical workflows together.",
    badgeColor: "bg-[#fbe2e7] text-[#901f37]",
    icon: Bot,
  },
  {
    id: "service",
    label: "Asana Service Management",
    tagline: "Service & Project Management",
    description:
      "Connect intake, deliverables, contracts, and timelines in one shared workspace. Automatically track budgets and WIP limits.",
    badgeColor: "bg-[#e2f1e8] text-[#1b6b3e]",
    icon: Workflow,
  },
  {
    id: "client",
    label: "Asana Client Management",
    tagline: "Client Portal & Passwordless OTP",
    description:
      "Onboard external stakeholders in seconds. Clients receive one-time email login codes and automated deliverable completion notifications.",
    badgeColor: "bg-[#e2ebf9] text-[#1e4a8c]",
    icon: Lock,
  },
  {
    id: "command",
    label: "Command by Asana",
    tagline: "Blocker Resolution & Escalations",
    description:
      "Instantly flag blockers, assign responsible resolvers, and dispatch automated action-required emails to keep sprints moving.",
    badgeColor: "bg-[#fdf0d5] text-[#855700]",
    icon: ShieldAlert,
  },
  {
    id: "stackai",
    label: "StackAI by Asana",
    tagline: "Custom Rules & Automations",
    description:
      "Design smart triggers, notification pipelines, and multi-agent coordination powered by deep codebase and workspace awareness.",
    badgeColor: "bg-[#eedffa] text-[#69229c]",
    icon: Sparkles,
  },
];

const AI_TEAMMATES = [
  {
    title: "Launch Coordinator",
    subtitle: "More predictable launches",
    bg: "bg-[#ff4f79]",
    eyes: "^ ^",
    tag: "Release Management",
  },
  {
    title: "Portfolio Advisor",
    subtitle: "Early warning on delivery risk",
    bg: "bg-[#be4bdb]",
    eyes: "> <",
    tag: "Executive Insights",
  },
  {
    title: "Compliance Manager",
    subtitle: "Continuous compliance",
    bg: "bg-[#0ca678]",
    eyes: "• •",
    tag: "Audit & Security",
  },
  {
    title: "Project Manager",
    subtitle: "Projects that start structured",
    bg: "bg-[#74b816]",
    eyes: "◉ ◉",
    tag: "Sprint Operations",
  },
  {
    title: "Client Liaison",
    subtitle: "Automated client deliverables",
    bg: "bg-[#228be6]",
    eyes: "◕ ◕",
    tag: "Portal Ops",
  },
];

export default function HomePage() {
  const { me } = useAuth();
  const [activeTab, setActiveTab] = useState("agentic");
  const [signupEmail, setSignupEmail] = useState("");
  const [activeAccordion, setActiveAccordion] = useState<string>("multiplayer");

  const currentTab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = signupEmail.trim() ? `/login?email=${encodeURIComponent(signupEmail.trim())}` : "/login";
    window.location.href = target;
  };

  return (
    <div className="min-h-screen bg-white text-[#151617] antialiased selection:bg-[#f06a6a]/20 selection:text-[#f06a6a]">
      {/* =========================================================================
          TOP NAVBAR (Asana.com matching)
         ========================================================================= */}
      <header className="sticky top-0 z-50 flex h-16 w-full items-center justify-between border-b border-black/5 bg-white px-6 lg:px-12">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2">
            <span className="relative flex size-6 shrink-0 items-center justify-center">
              <svg viewBox="0 0 32 32" className="size-full" fill="none" aria-hidden="true">
                <circle cx="16" cy="9" r="4.6" fill="#f06a6a" />
                <circle cx="8.5" cy="21.5" r="4.6" fill="#f06a6a" />
                <circle cx="23.5" cy="21.5" r="4.6" fill="#f06a6a" />
              </svg>
            </span>
            <span className="text-[22px] font-bold tracking-tight text-foreground lowercase">asana</span>
          </Link>

          <nav className="hidden items-center gap-6 text-[14px] font-medium text-[#151617] md:flex">
            <button className="flex items-center gap-1 hover:text-[#f06a6a] transition-colors cursor-pointer">
              Products <ChevronDown className="size-3.5 opacity-60" />
            </button>
            <button className="flex items-center gap-1 hover:text-[#f06a6a] transition-colors cursor-pointer">
              Solutions <ChevronDown className="size-3.5 opacity-60" />
            </button>
            <button className="flex items-center gap-1 hover:text-[#f06a6a] transition-colors cursor-pointer">
              Learning & support <ChevronDown className="size-3.5 opacity-60" />
            </button>
            <Link href="/pricing" className="hover:text-[#f06a6a] transition-colors">
              Pricing
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-4 text-[14px]">
          <button className="hidden items-center gap-1.5 text-muted hover:text-foreground cursor-pointer sm:flex">
            <Globe className="size-4" />
          </button>
          {me ? (
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center justify-center rounded-full bg-[#151617] px-5 font-semibold text-white transition-all hover:bg-black"
            >
              Go to Workspace →
            </Link>
          ) : (
            <>
              <Link href="/login" className="font-semibold text-[#151617] hover:text-[#f06a6a] transition-colors">
                Log in
              </Link>
              <button className="hidden font-medium text-[#151617] hover:text-[#f06a6a] transition-colors md:block">
                Contact sales
              </button>
              <Link
                href="/login"
                className="inline-flex h-9 items-center justify-center rounded-full bg-[#151617] px-4 font-semibold text-white transition-all hover:bg-black"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </header>

      {/* =========================================================================
          SECTION 1: DARK HERO BANNER (Screenshot 1)
         ========================================================================= */}
      <section className="relative overflow-hidden bg-[#101113] pt-16 pb-20 text-white">
        {/* Glow gradients */}
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[650px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-[#f06a6a]/20 to-[#a32244]/10 blur-[140px]" />

        <div className="relative mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-[44px] font-bold tracking-tight text-white sm:text-[60px] leading-[1.08]">
              Deliver real productivity for every team
            </h1>
          </div>

          {/* Interactive Pill Tabs */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
            {TABS.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "rounded-full px-5 py-2.5 text-[13.5px] font-semibold transition-all cursor-pointer",
                    active
                      ? "bg-[#fbe2e7] text-[#101113] shadow-md scale-102"
                      : "bg-[#242528] text-white/80 hover:bg-[#2e3034] hover:text-white"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Featured Card with Application Mockup */}
          <div className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#212225] p-6 lg:p-8 shadow-2xl">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className={cn("flex size-11 items-center justify-center rounded-2xl", currentTab.badgeColor)}>
                  <currentTab.icon className="size-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">{currentTab.tagline}</h3>
                  <p className="mt-1 text-sm text-white/70 max-w-2xl">{currentTab.description}</p>
                </div>
              </div>
              <Link
                href="/login"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#101113] hover:bg-white/90 transition-all self-start sm:self-auto"
              >
                <span>Launch in workspace</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {/* Inner Live Asana-Style Application Preview */}
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#ffffff] text-[#151617] shadow-xl">
              {/* App Mockup Top Bar */}
              <div className="flex items-center justify-between border-b border-border bg-[#f8f9fa] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="size-7 rounded-lg bg-[#f06a6a] flex items-center justify-center text-white font-bold text-xs">
                    SC
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-bold text-foreground">Summer Campaign Launch Readiness</span>
                      <ChevronDown className="size-3 text-muted" />
                    </div>
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-3">
                  <div className="flex -space-x-1.5">
                    <span className="flex size-6 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white ring-2 ring-white">RD</span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-blue-500 text-[10px] font-bold text-white ring-2 ring-white">SC</span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white ring-2 ring-white">RY</span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-[#242528] text-[9px] font-bold text-white ring-2 ring-white">+45</span>
                  </div>
                  <button className="rounded-full bg-[#151617] px-3 py-1 text-xs font-semibold text-white">Share</button>
                  <button className="rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-foreground">Customize</button>
                </div>
              </div>

              {/* App Mockup Sub-Nav Tabs */}
              <div className="flex border-b border-border bg-white px-4 text-xs font-medium text-muted">
                {["Overview", "List", "Board", "Timeline", "Calendar", "Workflow", "Messages"].map((t, idx) => (
                  <span
                    key={t}
                    className={cn(
                      "px-3 py-2.5 cursor-pointer border-b-2 transition-all",
                      idx === 1 ? "border-[#f06a6a] text-foreground font-semibold" : "border-transparent hover:text-foreground"
                    )}
                  >
                    {t}
                  </span>
                ))}
              </div>

              {/* App Mockup Task Rows */}
              <div className="divide-y divide-border/60 bg-white p-2">
                <div className="flex items-center justify-between rounded-lg px-3 py-2 text-xs hover:bg-[#f8f9fa] transition-colors">
                  <div className="flex items-center gap-3">
                    <span className="flex size-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                      <CheckCircle2 className="size-3 stroke-[3]" />
                    </span>
                    <span className="line-through text-muted font-medium">Finalize 3D creature key art assets</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10.5px] font-medium text-blue-600">Client Task</span>
                    <span className="text-[11px] text-muted">Completed today</span>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg px-3 py-2 text-xs bg-amber-500/[0.04] hover:bg-amber-500/[0.08] transition-colors">
                  <div className="flex items-center gap-3">
                    <span className="size-4 rounded-full border-2 border-amber-500" />
                    <span className="font-semibold text-foreground">Marketing landing page copy approval</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Blocked: API token approval</span>
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">Awaiting: Sarah Connor</span>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg px-3 py-2 text-xs hover:bg-[#f8f9fa] transition-colors">
                  <div className="flex items-center gap-3">
                    <span className="size-4 rounded-full border-2 border-border" />
                    <span className="font-medium text-foreground">Passwordless client review sign-off</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-600">OTP Enabled</span>
                    <span className="text-[11px] text-muted">Due Friday</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2: SIGN UP HERO WITH SOCIAL PROOF (Screenshot 5)
         ========================================================================= */}
      <section className="relative border-b border-border bg-[#fafbfc] py-14">
        {/* Subtle dot matrix background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: "radial-gradient(#d1d5db 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        <div className="relative mx-auto max-w-xl px-6 text-center">
          {/* SSO Pill Buttons */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-white px-5 text-xs font-semibold text-[#151617] shadow-xs hover:bg-surface-2 transition-all"
            >
              <svg className="size-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Sign up with Google</span>
            </Link>

            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-white px-5 text-xs font-semibold text-[#151617] shadow-xs hover:bg-surface-2 transition-all"
            >
              <svg className="size-4" viewBox="0 0 23 23">
                <path fill="#f35325" d="M1 1h10v10H1z" />
                <path fill="#81bc06" d="M12 1h10v10H12z" />
                <path fill="#05a6f0" d="M1 12h10v10H1z" />
                <path fill="#ffba08" d="M12 12h10v10H12z" />
              </svg>
              <span>Sign up with Microsoft</span>
            </Link>
          </div>

          <div className="my-4 flex items-center gap-3 text-xs text-muted">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Email input with black pill button */}
          <form onSubmit={handleSignupSubmit} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
              placeholder="name@company.com"
              className="h-11 flex-1 rounded-full border border-border bg-white px-4 text-xs text-foreground outline-none transition-all focus:border-[#151617] focus:ring-1 focus:ring-[#151617]"
              required
            />
            <button
              type="submit"
              className="h-11 rounded-full bg-[#151617] px-6 text-xs font-semibold text-white transition-all hover:bg-black cursor-pointer shadow-xs"
            >
              Sign up
            </button>
          </form>

          <p className="mt-3 text-[11px] text-muted">
            By signing up, I agree to Asana&apos;s Terms of Service and acknowledge the Privacy Statement.
          </p>

          {/* Social Proof Banner */}
          <div className="mt-10 pt-8 border-t border-border/70">
            <p className="text-xs font-medium text-muted uppercase tracking-wider">
              85% of Fortune 100 companies choose Asana
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-8 opacity-70 grayscale hover:opacity-100 transition-opacity">
              <span className="font-bold tracking-tighter text-lg font-serif">amazon</span>
              <span className="font-semibold text-base font-sans tracking-tight">&gt; accenture</span>
              <span className="font-serif italic font-bold text-sm">Johnson&amp;Johnson</span>
              <span className="font-bold text-base tracking-widest uppercase">DELL</span>
              <span className="font-bold text-sm tracking-widest uppercase">MERCK</span>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 3: "WHY PROJECTS SLIP WHEN WORK IS SCATTERED" (Screenshot 2)
         ========================================================================= */}
      <section className="py-24 bg-white">
        <div className="mx-auto max-w-6xl px-6 lg:px-8">
          {/* Animated/Wavy Team Connection Line */}
          <div className="relative mb-12 flex items-center justify-center">
            <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#f06a6a]/40 to-transparent" />
            <div className="absolute flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1.5 shadow-sm">
              <span className="flex size-7 items-center justify-center rounded-full bg-amber-500 font-bold text-xs text-white">
                👤
              </span>
              <span className="flex size-7 items-center justify-center rounded-full bg-blue-500/10 text-xs">
                💬
              </span>
              <span className="flex size-7 items-center justify-center rounded-full bg-purple-500/10 text-xs">
                ✨
              </span>
            </div>
          </div>

          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-[34px] font-bold tracking-tight text-[#151617] sm:text-[44px] leading-tight">
              Why projects slip when work is scattered
            </h2>
          </div>

          <div className="mt-16 grid gap-8 sm:grid-cols-3">
            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-6">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[#f06a6a]/10 text-[#f06a6a]">
                <CheckCircle2 className="size-5" />
              </div>
              <h3 className="text-base font-bold text-[#151617]">Projects are spread across tools and inboxes</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Critical tasks, client feedback, and deliverables get lost between chat channels, spreadsheets, and lost emails.
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-6">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
                <Layers className="size-5" />
              </div>
              <h3 className="text-base font-bold text-[#151617]">No shared view of progress and deadlines</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Neither team members nor clients have clear visibility into who owns what, which items are blocked, or what is due next.
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-6">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
                <Zap className="size-5" />
              </div>
              <h3 className="text-base font-bold text-[#151617]">Status updates eat the week</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Every Friday you chase updates, format slides, and manually ping blocker owners instead of shipping high-impact work.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 4: AI TEAMMATES CAROUSEL (Screenshot 3)
         ========================================================================= */}
      <section className="border-t border-border bg-[#f8f9fa] py-24">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
              AI TEAMMATES
            </span>
            <h2 className="mt-2 text-[36px] font-bold tracking-tight text-[#151617] sm:text-[46px] leading-tight">
              Your team just got bigger
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Pre-built AI agents that work alongside your team inside real workflows, with shared memory, governance, and context from the Work Graph, so they are ready to go on day one.
            </p>
            <div className="mt-6 flex justify-center">
              <Link
                href="/login"
                className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-white px-6 text-xs font-semibold text-[#151617] shadow-xs hover:bg-surface-2 transition-all"
              >
                Explore AI Teammates
              </Link>
            </div>
          </div>

          {/* AI Agents Grid / Carousel Cards */}
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {AI_TEAMMATES.map((agent) => (
              <div
                key={agent.title}
                className="group flex flex-col justify-between rounded-2xl border border-border/80 bg-white p-5 shadow-xs transition-all hover:-translate-y-1 hover:border-[#f06a6a]/40 hover:shadow-card"
              >
                <div>
                  {/* Creature badge */}
                  <div
                    className={cn(
                      "mb-5 flex size-14 items-center justify-center rounded-2xl text-white font-mono font-bold text-sm shadow-md transition-transform group-hover:scale-105",
                      agent.bg
                    )}
                  >
                    {agent.eyes}
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {agent.tag}
                  </span>
                  <h4 className="mt-1 text-base font-bold text-[#151617]">{agent.title}</h4>
                </div>
                <p className="mt-3 text-xs text-muted">{agent.subtitle}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 5: "AI THAT WORKS THE WAY YOUR TEAM WORKS" (Screenshot 4)
         ========================================================================= */}
      <section className="py-24 bg-white border-t border-border">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-14">
            <h2 className="text-[34px] font-bold tracking-tight text-[#151617] sm:text-[44px] leading-tight">
              AI that works the way your team works
            </h2>
          </div>

          <div className="grid gap-10 lg:grid-cols-12 items-center">
            {/* Left Mockup with Task Conversation (Screenshot 4) */}
            <div className="lg:col-span-7 rounded-3xl bg-[#e9f4f9] p-6 lg:p-10 border border-blue-100">
              <div className="rounded-2xl border border-border bg-white p-5 shadow-md space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-3 text-xs font-semibold text-muted">
                  <span className="flex items-center gap-1.5">
                    <MessageSquare className="size-3.5 text-accent" />
                    Comments
                  </span>
                  <span>Activity stream</span>
                </div>

                <div className="space-y-4 text-xs">
                  {/* Comment 1 */}
                  <div className="flex items-start gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-500 font-bold text-xs text-white">
                      RD
                    </span>
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Roger Dorn</span>
                        <span className="text-[11px] text-muted">20 mins ago</span>
                      </div>
                      <p className="mt-1 text-foreground leading-relaxed">
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-700">
                          ✨ Beacon
                        </span>{" "}
                        has the Quality Assurance team reviewed the latest round of product revisions? cc:{" "}
                        <span className="rounded bg-surface-2 px-1 py-0.5 font-medium text-foreground">@Rachel Yi</span>
                      </p>
                    </div>
                  </div>

                  {/* Comment 2 - AI Teammate reply */}
                  <div className="flex items-start gap-3 rounded-xl bg-blue-500/[0.04] p-3 border border-blue-500/20">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#f06a6a] to-amber-500 font-bold text-xs text-white">
                      ✨
                    </span>
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Beacon</span>
                        <span className="rounded bg-blue-500/10 px-1.5 py-0.2 text-[10px] font-medium text-blue-700">AI Teammate</span>
                        <span className="text-[11px] text-muted">19 minutes ago</span>
                      </div>
                      <p className="mt-1 text-foreground leading-relaxed">
                        <span className="font-medium text-foreground">Roger Dorn</span> It appears they looked at it yesterday. There are durability questions in the comments of{" "}
                        <span className="font-semibold text-accent underline cursor-pointer">
                          ✓ Quality Review #1839
                        </span>
                        .
                      </p>
                    </div>
                  </div>

                  {/* Comment 3 */}
                  <div className="flex items-start gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-bold text-xs text-white">
                      RY
                    </span>
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Rachel Yi</span>
                        <span className="text-[11px] text-muted">12 minutes ago</span>
                      </div>
                      <p className="mt-1 text-foreground">
                        Fixing the durability constraints now. Re-delivering for client approval shortly!
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Accordion */}
            <div className="lg:col-span-5 space-y-4">
              <div
                className={cn(
                  "rounded-2xl border p-5 transition-all cursor-pointer",
                  activeAccordion === "workgraph"
                    ? "border-[#151617] bg-white shadow-sm"
                    : "border-border bg-[#f8f9fa] hover:bg-white"
                )}
                onClick={() => setActiveAccordion("workgraph")}
              >
                <h3 className="text-lg font-bold text-[#151617]">Asana Work Graph®</h3>
                {activeAccordion === "workgraph" && (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Our proprietary relational model maps people, projects, goals, and conversations into a single connected graph, enabling AI agents to act with full institutional memory.
                  </p>
                )}
              </div>

              <div
                className={cn(
                  "rounded-2xl border p-5 transition-all cursor-pointer",
                  activeAccordion === "multiplayer"
                    ? "border-[#151617] bg-white shadow-sm"
                    : "border-border bg-[#f8f9fa] hover:bg-white"
                )}
                onClick={() => setActiveAccordion("multiplayer")}
              >
                <h3 className="text-lg font-bold text-[#151617]">Multiplayer</h3>
                {activeAccordion === "multiplayer" && (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Every workflow, app, and agent runs in a shared space where humans and agents act on the same plan, see the same context, and get smarter with every interaction. Multiple humans can train, guide, and improve any agent.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          FOOTER
         ========================================================================= */}
      <footer className="border-t border-border bg-[#101113] py-16 text-white">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <div className="flex items-center gap-2">
              <span className="relative flex size-6 shrink-0 items-center justify-center">
                <svg viewBox="0 0 32 32" className="size-full" fill="none" aria-hidden="true">
                  <circle cx="16" cy="9" r="4.6" fill="#f06a6a" />
                  <circle cx="8.5" cy="21.5" r="4.6" fill="#f06a6a" />
                  <circle cx="23.5" cy="21.5" r="4.6" fill="#f06a6a" />
                </svg>
              </span>
              <span className="text-[20px] font-bold tracking-tight text-white lowercase">asana</span>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-white/60">
              <Link href="/login" className="hover:text-white transition-colors">Team Workspace</Link>
              <Link href="/login" className="hover:text-white transition-colors">Client Portal (OTP)</Link>
              <Link href="/terms" className="hover:text-white transition-colors">Terms &amp; Privacy</Link>
              <span>&copy; {new Date().getFullYear()} Asana, Inc.</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
