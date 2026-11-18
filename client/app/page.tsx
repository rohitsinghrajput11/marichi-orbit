"use client";

import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Layers,
  Lock,
  ShieldAlert,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/components/ui";

/* -------------------------------------------------------------------------
   Hero Tab Data (Screenshot 1)
------------------------------------------------------------------------- */
interface TabItem {
  id: string;
  label: string;
  tagline: string;
  description: string;
  badgeBg: string;
  iconBg: string;
  iconColor: string;
  icon: typeof Bot;
  previewTitle: string;
  previewBadge: string;
  previewTasks: Array<{
    title: string;
    tag: string;
    tagTone: string;
    due: string;
    done?: boolean;
    blocked?: boolean;
  }>;
}

const TABS: TabItem[] = [
  {
    id: "agentic",
    label: "Agentic Work Management",
    tagline: "Agentic Work Management",
    description:
      "Agentic Work Management brings together AI Teammates, AI Studio, Orbit Dash, and MCP and AI Connectors — so your team and your agents run critical workflows together.",
    badgeBg: "bg-[#fbe2e7] text-[#901f37]",
    iconBg: "bg-[#ff4d79]/15 text-[#ff4d79]",
    iconColor: "#ff4d79",
    icon: Bot,
    previewTitle: "Summer Campaign Launch Readiness",
    previewBadge: "Agentic Sprint 14",
    previewTasks: [
      {
        title: "Finalize 3D creature key art assets",
        tag: "Client Deliverable",
        tagTone: "bg-blue-500/10 text-blue-700",
        due: "Completed today",
        done: true,
      },
      {
        title: "Marketing landing page copy approval",
        tag: "Blocked: API token approval",
        tagTone: "bg-amber-500/15 text-amber-800",
        due: "Awaiting: Sarah Connor",
        blocked: true,
      },
      {
        title: "Passwordless client review sign-off",
        tag: "OTP Portal Enabled",
        tagTone: "bg-emerald-500/10 text-emerald-700",
        due: "Due Friday",
      },
    ],
  },
  {
    id: "service",
    label: "Orbit Service Management",
    tagline: "Service & Project Management",
    description:
      "One AI-native system for project delivery, internal facilities, and IT operations. Connect intake, SLAs, and cross-functional teams in one unified place.",
    badgeBg: "bg-[#e2f1e8] text-[#1b6b3e]",
    iconBg: "bg-[#10b981]/15 text-[#10b981]",
    iconColor: "#10b981",
    icon: Workflow,
    previewTitle: "IT & Operations Service Intake",
    previewBadge: "SLA: 99.9%",
    previewTasks: [
      {
        title: "Provision Okta SSO for client portal onboarding",
        tag: "Security Review",
        tagTone: "bg-emerald-500/10 text-emerald-700",
        due: "Resolved",
        done: true,
      },
      {
        title: "Quarterly SOC2 compliance automated audit scan",
        tag: "Running: Compliance Manager",
        tagTone: "bg-purple-500/10 text-purple-700",
        due: "Auto-syncing",
      },
      {
        title: "Configure external customer ticketing pipeline",
        tag: "Operations",
        tagTone: "bg-blue-500/10 text-blue-700",
        due: "Due in 3 days",
      },
    ],
  },
  {
    id: "client",
    label: "Orbit Client Management",
    tagline: "Client Portal & Passwordless OTP",
    description:
      "Invite and onboard external clients effortlessly. Clients log in securely with 6-digit email OTPs, review live progress, and receive deliverables with file attachments.",
    badgeBg: "bg-[#e2ebf9] text-[#1e4a8c]",
    iconBg: "bg-[#3b82f6]/15 text-[#3b82f6]",
    iconColor: "#3b82f6",
    icon: Lock,
    previewTitle: "Enterprise Client Portal & Reviews",
    previewBadge: "External Clients Active",
    previewTasks: [
      {
        title: "Send milestone deliverable to Acme Corp",
        tag: "Attached: Deck_v4.pdf",
        tagTone: "bg-emerald-500/10 text-emerald-700",
        due: "Delivered & Emailed",
        done: true,
      },
      {
        title: "Client review on design system tokens",
        tag: "Passwordless OTP",
        tagTone: "bg-blue-500/10 text-blue-700",
        due: "In Review",
      },
      {
        title: "Sign-off on production rollout plan",
        tag: "Client Action Required",
        tagTone: "bg-amber-500/15 text-amber-800",
        due: "Pending feedback",
      },
    ],
  },
  {
    id: "command",
    label: "Command by Orbit",
    tagline: "Blocker Resolution & Escalations",
    description:
      "Eliminate delivery stalls. Moving any task to blocked instantly prompts for the blocker reason, responsible person, and dispatches an automated resolution action email.",
    badgeBg: "bg-[#fdf0d5] text-[#855700]",
    iconBg: "bg-[#f59e0b]/15 text-[#f59e0b]",
    iconColor: "#f59e0b",
    icon: ShieldAlert,
    previewTitle: "Incident & Blocker Escalation Radar",
    previewBadge: "Zero Unattended Blockers",
    previewTasks: [
      {
        title: "Database schema migration approval",
        tag: "Blocked: DBA Lead",
        tagTone: "bg-red-500/15 text-red-700",
        due: "Action email sent 12m ago",
        blocked: true,
      },
      {
        title: "Third-party payment gateway sandbox webhook",
        tag: "Resolution in progress",
        tagTone: "bg-amber-500/15 text-amber-800",
        due: "Assigned to Dev Lead",
      },
      {
        title: "Unblock client onboarding email queue",
        tag: "SMTP Recovered",
        tagTone: "bg-emerald-500/10 text-emerald-700",
        due: "Cleared",
        done: true,
      },
    ],
  },
  {
    id: "stackai",
    label: "StackAI by Orbit",
    tagline: "Custom Rules & Autonomous Agents",
    description:
      "Deploy custom multi-agent workflows across your codebase and workspaces. AI Teammates summarize comments, flag risks, and draft pull requests.",
    badgeBg: "bg-[#eedffa] text-[#69229c]",
    iconBg: "bg-[#a855f7]/15 text-[#a855f7]",
    iconColor: "#a855f7",
    icon: Sparkles,
    previewTitle: "Autonomous Agent Orchestration",
    previewBadge: "4 Active Agents",
    previewTasks: [
      {
        title: "Portfolio Advisor: Risk velocity analysis",
        tag: "Report Generated",
        tagTone: "bg-purple-500/10 text-purple-700",
        due: "Hourly auto-run",
        done: true,
      },
      {
        title: "Beacon Agent: Comment thread sentiment & actions",
        tag: "Watching 18 items",
        tagTone: "bg-blue-500/10 text-blue-700",
        due: "Continuous",
      },
      {
        title: "Launch Coordinator: Final checklist verification",
        tag: "All green",
        tagTone: "bg-emerald-500/10 text-emerald-700",
        due: "Ready for launch",
        done: true,
      },
    ],
  },
];

/* -------------------------------------------------------------------------
   SVG Creature Components for AI Teammates (Screenshot 3)
------------------------------------------------------------------------- */
function LaunchCoordinatorCreature() {
  return (
    <svg viewBox="0 0 100 80" className="size-24 drop-shadow-md" fill="none">
      <defs>
        <radialGradient id="pinkGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ff7b9a" />
          <stop offset="60%" stopColor="#ff3366" />
          <stop offset="100%" stopColor="#d81b60" />
        </radialGradient>
      </defs>
      {/* 3 puffy overlapping lobes */}
      <ellipse cx="28" cy="45" rx="20" ry="24" fill="url(#pinkGrad)" />
      <ellipse cx="50" cy="38" rx="22" ry="26" fill="url(#pinkGrad)" />
      <ellipse cx="72" cy="45" rx="20" ry="24" fill="url(#pinkGrad)" />
      {/* Specular highlights */}
      <ellipse cx="44" cy="24" rx="8" ry="4" fill="#ffffff" opacity="0.35" transform="rotate(-15 44 24)" />
      <ellipse cx="24" cy="32" rx="5" ry="3" fill="#ffffff" opacity="0.25" />
      {/* Cute star eyes */}
      <path d="M 38 40 Q 40 34 44 34 Q 40 34 38 28 Q 36 34 32 34 Q 36 34 38 40 Z" fill="#151617" />
      <path d="M 60 40 Q 62 34 66 34 Q 62 34 60 28 Q 58 34 54 34 Q 58 34 60 40 Z" fill="#151617" />
    </svg>
  );
}

function PortfolioAdvisorCreature() {
  return (
    <svg viewBox="0 0 100 80" className="size-24 drop-shadow-md" fill="none">
      <defs>
        <radialGradient id="purpleGrad" cx="30%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#e879f9" />
          <stop offset="60%" stopColor="#c026d3" />
          <stop offset="100%" stopColor="#7e22ce" />
        </radialGradient>
      </defs>
      {/* L-shaped / Tetromino puffy rounded blocks */}
      <rect x="20" y="28" width="28" height="38" rx="14" fill="url(#purpleGrad)" />
      <rect x="42" y="40" width="38" height="26" rx="13" fill="url(#purpleGrad)" />
      <circle cx="34" cy="28" r="16" fill="url(#purpleGrad)" />
      {/* Gloss */}
      <ellipse cx="32" cy="18" rx="7" ry="3.5" fill="#ffffff" opacity="0.4" />
      <ellipse cx="60" cy="44" rx="8" ry="3.5" fill="#ffffff" opacity="0.3" />
      {/* Cute >< squint eyes */}
      <path d="M 28 32 L 35 36 L 28 40" stroke="#151617" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 44 32 L 37 36 L 44 40" stroke="#151617" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ComplianceManagerCreature() {
  return (
    <svg viewBox="0 0 100 80" className="size-24 drop-shadow-md" fill="none">
      <defs>
        <radialGradient id="tealGrad" cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="60%" stopColor="#0d9488" />
          <stop offset="100%" stopColor="#064e3b" />
        </radialGradient>
      </defs>
      {/* Ribbed pill capsule */}
      <ellipse cx="50" cy="42" rx="28" ry="26" fill="url(#tealGrad)" />
      <path d="M 32 30 Q 50 34 68 30" stroke="#042f2e" strokeWidth="2.5" opacity="0.25" fill="none" />
      <path d="M 30 44 Q 50 48 70 44" stroke="#042f2e" strokeWidth="2.5" opacity="0.25" fill="none" />
      <path d="M 34 58 Q 50 62 66 58" stroke="#042f2e" strokeWidth="2.5" opacity="0.25" fill="none" />
      {/* Specular */}
      <ellipse cx="45" cy="22" rx="12" ry="4" fill="#ffffff" opacity="0.35" />
      {/* Bold vertical slit eyes */}
      <rect x="40" y="36" width="4.5" height="12" rx="2.25" fill="#042f2e" />
      <rect x="55" y="36" width="4.5" height="12" rx="2.25" fill="#042f2e" />
    </svg>
  );
}

function ProjectManagerCreature() {
  return (
    <svg viewBox="0 0 100 80" className="size-24 drop-shadow-md" fill="none">
      <defs>
        <radialGradient id="greenGrad" cx="30%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#bef264" />
          <stop offset="60%" stopColor="#84cc16" />
          <stop offset="100%" stopColor="#4d7c0f" />
        </radialGradient>
      </defs>
      {/* Puffy 4-lobed rounded creature */}
      <circle cx="34" cy="46" r="18" fill="url(#greenGrad)" />
      <circle cx="66" cy="46" r="18" fill="url(#greenGrad)" />
      <circle cx="42" cy="32" r="19" fill="url(#greenGrad)" />
      <circle cx="58" cy="32" r="19" fill="url(#greenGrad)" />
      {/* Gloss */}
      <ellipse cx="44" cy="20" rx="9" ry="4" fill="#ffffff" opacity="0.4" />
      {/* Big glossy round eyes */}
      <circle cx="42" cy="38" r="4.5" fill="#151617" />
      <circle cx="40.5" cy="36.5" r="1.5" fill="#ffffff" />
      <circle cx="58" cy="38" r="4.5" fill="#151617" />
      <circle cx="56.5" cy="36.5" r="1.5" fill="#ffffff" />
    </svg>
  );
}

function ClientLiaisonCreature() {
  return (
    <svg viewBox="0 0 100 80" className="size-24 drop-shadow-md" fill="none">
      <defs>
        <radialGradient id="blueGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="60%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </radialGradient>
      </defs>
      <rect x="25" y="22" width="50" height="42" rx="21" fill="url(#blueGrad)" />
      <circle cx="35" cy="48" r="14" fill="url(#blueGrad)" />
      <circle cx="65" cy="48" r="14" fill="url(#blueGrad)" />
      <ellipse cx="45" cy="22" rx="10" ry="3.5" fill="#ffffff" opacity="0.4" />
      {/* Cute happy eyes */}
      <path d="M 38 40 Q 42 36 46 40" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path d="M 54 40 Q 58 36 62 40" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const AI_TEAMMATES = [
  {
    title: "Launch Coordinator",
    subtitle: "More predictable launches",
    component: LaunchCoordinatorCreature,
  },
  {
    title: "Portfolio Advisor",
    subtitle: "Early warning on delivery risk",
    component: PortfolioAdvisorCreature,
  },
  {
    title: "Compliance Manager",
    subtitle: "Continuous compliance",
    component: ComplianceManagerCreature,
  },
  {
    title: "Project Manager",
    subtitle: "Projects that start structured",
    component: ProjectManagerCreature,
  },
  {
    title: "Client Liaison",
    subtitle: "Automated deliverables & sign-off",
    component: ClientLiaisonCreature,
  },
];

/* -------------------------------------------------------------------------
   Main Landing Page Component
------------------------------------------------------------------------- */
export default function HomePage() {
  const { me } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string>("agentic");
  const [signupEmail, setSignupEmail] = useState<string>("");
  const [carouselIndex, setCarouselIndex] = useState<number>(0);
  const [activeAccordion, setActiveAccordion] = useState<string>("multiplayer");
  const [year, setYear] = useState<number>();

  useEffect(() => {
    const timer = window.setTimeout(() => setYear(new Date().getFullYear()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const currentTab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = signupEmail.trim()
      ? `/login?email=${encodeURIComponent(signupEmail.trim())}`
      : "/login";
    router.push(target);
  };

  const nextCarousel = () => {
    if (carouselIndex < AI_TEAMMATES.length - 4) {
      setCarouselIndex((prev) => prev + 1);
    }
  };

  const prevCarousel = () => {
    if (carouselIndex > 0) {
      setCarouselIndex((prev) => prev - 1);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#151617] antialiased selection:bg-[#f06a6a]/20 selection:text-[#f06a6a]">
      {/* =========================================================================
          TOP NAVBAR (Screenshot 1 & Screenshot 5 authentic Asana header)
         ========================================================================= */}
      <header className="sticky top-0 z-50 flex h-16 w-full items-center justify-between border-b border-black/5 bg-white px-6 lg:px-12">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            {/* Authentic 3-dot Emblem in coral #f06a6a */}
            <span className="relative flex size-6 shrink-0 items-center justify-center">
              <svg viewBox="0 0 32 32" className="size-full transition-transform group-hover:scale-105" fill="none" aria-hidden="true">
                <circle cx="16" cy="9" r="4.6" fill="#f06a6a" />
                <circle cx="8.5" cy="21.5" r="4.6" fill="#f06a6a" />
                <circle cx="23.5" cy="21.5" r="4.6" fill="#f06a6a" />
              </svg>
            </span>
            <span className="text-[22px] font-bold tracking-tight text-[#151617]">Marichi Orbit</span>
          </Link>

          <nav className="hidden items-center gap-7 text-[14px] font-medium text-[#151617] md:flex">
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
              className="inline-flex h-10 items-center justify-center rounded-full bg-[#151617] px-5 font-semibold text-white transition-all hover:bg-black shadow-xs"
            >
              Go to Workspace →
            </Link>
          ) : (
            <>
              <Link href="/login" className="font-semibold text-[#151617] hover:text-[#f06a6a] transition-colors">
                Log in
              </Link>
              <Link
                href="/login"
                className="hidden font-medium text-[#151617] rounded-full border border-gray-300 px-4 py-1.5 text-xs hover:border-black transition-colors md:block"
              >
                Contact sales
              </Link>
              <Link
                href="/login"
                className="inline-flex h-9 items-center justify-center rounded-full bg-[#151617] px-4 font-semibold text-white transition-all hover:bg-black text-xs shadow-xs"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </header>

      {/* =========================================================================
          SECTION 1: DARK OBSIDIAN HERO (Screenshot 1)
          #101113 obsidian canvas, pill tab switchers, and app preview card
         ========================================================================= */}
      <section className="relative overflow-hidden bg-[#101113] pt-16 pb-20 text-white">
        {/* Soft atmospheric ambient glow */}
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[650px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-[#f06a6a]/20 to-[#a32244]/10 blur-[140px]" />

        <div className="relative mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-[44px] font-bold tracking-tight text-white sm:text-[62px] leading-[1.06]">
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
                      ? "bg-[#fbe2e7] text-[#901f37] shadow-md scale-102"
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
                <div
                  className="flex size-12 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: `${currentTab.iconColor}20`, color: currentTab.iconColor }}
                >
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

            {/* Inner Live Asana-Style Application Preview Card */}
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white text-[#151617] shadow-xl">
              {/* Top Bar of the App Mockup */}
              <div className="flex items-center justify-between border-b border-border bg-[#f8f9fa] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="size-7 rounded-lg bg-[#f06a6a] flex items-center justify-center text-white font-bold text-xs shadow-xs">
                    SC
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-bold text-foreground">{currentTab.previewTitle}</span>
                    <ChevronDown className="size-3 text-muted" />
                  </div>
                  <span className="hidden sm:inline-flex rounded-full bg-[#fbe2e7] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#901f37]">
                    {currentTab.previewBadge}
                  </span>
                </div>

                <div className="hidden sm:flex items-center gap-3">
                  <div className="flex -space-x-1.5">
                    <span className="flex size-6 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white ring-2 ring-white">
                      RD
                    </span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-blue-500 text-[10px] font-bold text-white ring-2 ring-white">
                      SC
                    </span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white ring-2 ring-white">
                      RY
                    </span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-[#242528] text-[9px] font-bold text-white ring-2 ring-white">
                      +45
                    </span>
                  </div>
                  <button className="rounded-full bg-[#151617] px-3 py-1 text-xs font-semibold text-white">Share</button>
                  <button className="rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-foreground">
                    Customize
                  </button>
                </div>
              </div>

              {/* Sub-Nav Tabs */}
              <div className="flex border-b border-border bg-white px-4 text-xs font-medium text-muted">
                {["Overview", "List", "Board", "Timeline", "Calendar", "Workflow", "Messages"].map((t, idx) => (
                  <span
                    key={t}
                    className={cn(
                      "px-3 py-2.5 cursor-pointer border-b-2 transition-all",
                      idx === 1
                        ? "border-[#f06a6a] text-foreground font-semibold"
                        : "border-transparent hover:text-foreground"
                    )}
                  >
                    {t}
                  </span>
                ))}
              </div>

              {/* Task Rows inside Mockup */}
              <div className="divide-y divide-border/60 bg-white p-2">
                {currentTab.previewTasks.map((task, i) => (
                  <div
                    key={i}
                    className={cn(
                      "flex items-center justify-between rounded-lg px-3 py-2.5 text-xs transition-colors",
                      task.blocked
                        ? "bg-amber-500/[0.05] hover:bg-amber-500/[0.08]"
                        : "hover:bg-[#f8f9fa]"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      {task.done ? (
                        <span className="flex size-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                          <Check className="size-3 stroke-[3]" />
                        </span>
                      ) : task.blocked ? (
                        <span className="size-4 rounded-full border-2 border-amber-500" />
                      ) : (
                        <span className="size-4 rounded-full border-2 border-border" />
                      )}
                      <span
                        className={cn(
                          "font-medium",
                          task.done ? "line-through text-muted" : task.blocked ? "font-semibold text-foreground" : "text-foreground"
                        )}
                      >
                        {task.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", task.tagTone)}>
                        {task.tag}
                      </span>
                      <span className="text-[11px] text-muted">{task.due}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2: SIGN UP HERO WITH FORTUNE 100 SOCIAL PROOF (Screenshot 5)
         ========================================================================= */}
      <section className="relative border-b border-border bg-[#fafbfc] py-14">
        {/* Subtle dot matrix pattern matching Asana */}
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

          {/* Email Input with Pill Button */}
          <form onSubmit={handleSignupSubmit} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
              placeholder="name@company.com"
              className="h-11 flex-1 rounded-full border border-border bg-white px-5 text-xs text-foreground outline-none transition-all focus:border-[#151617] focus:ring-1 focus:ring-[#151617]"
              required
            />
            <button
              type="submit"
              className="h-11 rounded-full bg-[#151617] px-7 text-xs font-semibold text-white transition-all hover:bg-black cursor-pointer shadow-xs"
            >
              Sign up
            </button>
          </form>

          <p className="mt-3 text-[11px] text-muted">
            By signing up, I agree to Marichi Orbit&apos;s Terms of Service and acknowledge the Privacy Statement.
          </p>

          {/* Social Proof Banner */}
          <div className="mt-10 pt-8 border-t border-border/70">
            <p className="text-xs font-medium text-muted uppercase tracking-wider">
              85% of Fortune 100 companies choose Marichi Orbit¹
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-8 opacity-75 grayscale hover:opacity-100 transition-opacity">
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
          {/* Smooth Wavy Curved Ribbon Line with Center Badge */}
          <div className="relative mb-12 flex items-center justify-center">
            <svg
              className="w-full max-w-3xl h-14"
              viewBox="0 0 800 60"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M 20 30 C 180 30, 240 10, 400 10 C 560 10, 620 50, 780 50"
                stroke="url(#wavyGradient)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <defs>
                <linearGradient id="wavyGradient" x1="0" y1="0" x2="800" y2="0" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#f06a6a" stopOpacity="0.2" />
                  <stop offset="0.5" stopColor="#f06a6a" />
                  <stop offset="1" stopColor="#ff758f" stopOpacity="0.2" />
                </linearGradient>
              </defs>
            </svg>

            {/* Floating Center Badge on the Wavy Line */}
            <div className="absolute flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1.5 shadow-md">
              <span className="flex size-7 items-center justify-center rounded-full bg-amber-500 font-bold text-xs text-white shadow-xs">
                👤
              </span>
              <span className="flex size-7 items-center justify-center rounded-full bg-blue-500/10 text-xs text-blue-600">
                💬
              </span>
              <span className="flex size-7 items-center justify-center rounded-full bg-purple-500/10 text-xs text-purple-600">
                ✨
              </span>
            </div>
          </div>

          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-[34px] font-bold tracking-tight text-[#151617] sm:text-[46px] leading-tight">
              Why projects slip when work is scattered
            </h2>
          </div>

          <div className="mt-16 grid gap-8 sm:grid-cols-3">
            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-7 transition-all hover:border-black/20 hover:shadow-xs">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[#f06a6a]/10 text-[#f06a6a]">
                <CheckCircle2 className="size-5" />
              </div>
              <h3 className="text-base font-bold text-[#151617]">Projects are spread across tools and inboxes</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Critical tasks, client feedback, and deliverables get lost between chat channels, spreadsheets, and lost emails.
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-7 transition-all hover:border-black/20 hover:shadow-xs">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
                <Layers className="size-5" />
              </div>
              <h3 className="text-base font-bold text-[#151617]">No shared view of progress and deadlines</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Neither team members nor clients have clear visibility into who owns what, which items are blocked, or what is due next.
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-[#fbfcfd] p-7 transition-all hover:border-black/20 hover:shadow-xs">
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
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
                AI TEAMMATES
              </span>
              <h2 className="mt-2 text-[36px] font-bold tracking-tight text-[#151617] sm:text-[48px] leading-tight">
                Your team just got bigger
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Pre-built AI agents that work alongside your team inside real workflows, with shared memory, governance, and context from the Work Graph, so they are ready to go on day one.
              </p>
              <div className="mt-6">
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-white px-6 text-xs font-semibold text-[#151617] shadow-xs hover:bg-surface-2 transition-all"
                >
                  Explore AI Teammates
                </Link>
              </div>
            </div>

            {/* Carousel Arrow Controls (Screenshot 3) */}
            <div className="flex items-center gap-3">
              <button
                onClick={prevCarousel}
                disabled={carouselIndex === 0}
                aria-label="Previous agent"
                className={cn(
                  "flex size-11 items-center justify-center rounded-full border transition-all cursor-pointer",
                  carouselIndex === 0
                    ? "border-border text-muted/40 cursor-not-allowed bg-white"
                    : "border-black/20 text-[#151617] hover:border-black bg-white"
                )}
              >
                <ArrowLeft className="size-4" />
              </button>
              <button
                onClick={nextCarousel}
                disabled={carouselIndex >= AI_TEAMMATES.length - 4}
                aria-label="Next agent"
                className={cn(
                  "flex size-11 items-center justify-center rounded-full transition-all cursor-pointer shadow-xs",
                  carouselIndex >= AI_TEAMMATES.length - 4
                    ? "border border-border text-muted/40 cursor-not-allowed bg-white"
                    : "bg-[#151617] text-white hover:bg-black"
                )}
              >
                <ArrowRight className="size-4" />
              </button>
            </div>
          </div>

          {/* Carousel Track with 3D Puffy Creature Cards */}
          <div className="overflow-hidden">
            <div
              className="flex gap-5 transition-transform duration-300 ease-out"
              style={{
                transform: `translateX(-${carouselIndex * 260}px)`,
              }}
            >
              {AI_TEAMMATES.map((agent) => {
                const CreatureIcon = agent.component;
                return (
                  <div
                    key={agent.title}
                    className="group min-w-[240px] flex-1 flex flex-col justify-between rounded-2xl border border-border/80 bg-white p-6 shadow-xs transition-all hover:-translate-y-1 hover:border-[#f06a6a]/40 hover:shadow-card"
                  >
                    <div>
                      {/* Creature illustration container */}
                      <div className="mb-6 flex h-28 items-center justify-center transition-transform group-hover:scale-105">
                        <CreatureIcon />
                      </div>
                      <h4 className="text-base font-bold text-[#151617]">{agent.title}</h4>
                    </div>
                    <p className="mt-3 text-xs text-muted leading-relaxed">{agent.subtitle}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 5: "AI THAT WORKS THE WAY YOUR TEAM WORKS" (Screenshot 4)
         ========================================================================= */}
      <section className="py-24 bg-white border-t border-border">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mb-14">
            <h2 className="text-[34px] font-bold tracking-tight text-[#151617] sm:text-[46px] leading-tight">
              AI that works the way your team works
            </h2>
          </div>

          <div className="grid gap-10 lg:grid-cols-12 items-center">
            {/* Left Mockup: Task Conversation inside Pastel Frame (Screenshot 4) */}
            <div className="lg:col-span-7 rounded-[32px] bg-[#e6f4fa] p-6 lg:p-10 border border-blue-100">
              <div className="rounded-2xl border border-border bg-white p-6 shadow-md space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-3 text-xs font-semibold text-muted">
                  <span className="flex items-center gap-1.5 text-foreground font-bold">
                    Comments <ChevronDown className="size-3 text-muted" />
                  </span>
                  <span className="text-[11px] text-muted">Activity Stream</span>
                </div>

                <div className="space-y-4 text-xs">
                  {/* Task creation notice */}
                  <div className="flex items-center gap-2.5 text-muted text-[11.5px]">
                    <span className="flex size-6 items-center justify-center rounded-full bg-amber-500 font-bold text-[10px] text-white">
                      RD
                    </span>
                    <span>
                      <strong className="text-foreground font-semibold">Roger Dorn</strong> created this task
                    </span>
                    <span>20 mins ago</span>
                  </div>

                  {/* Comment 1: Roger Dorn */}
                  <div className="flex items-start gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-500 font-bold text-xs text-white">
                      RD
                    </span>
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Roger Dorn</span>
                        <span className="text-[11px] text-muted">20 mins ago</span>
                      </div>
                      <p className="mt-1 text-foreground leading-relaxed">
                        <span className="inline-flex items-center gap-1 rounded bg-[#fdf0d5] px-1.5 py-0.5 font-medium text-[#855700]">
                          “ Beacon
                        </span>{" "}
                        has the Quality Assurance team reviewed the latest round of product revisions? cc:{" "}
                        <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 font-medium text-foreground">
                          <span className="size-3.5 rounded-full bg-emerald-500 text-[8px] flex items-center justify-center text-white font-bold">
                            RY
                          </span>
                          Rachel Yi
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Comment 2: Beacon AI Teammate reply */}
                  <div className="flex items-start gap-3 rounded-xl bg-blue-500/[0.04] p-3.5 border border-blue-500/20">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#fdf0d5] text-[#855700] font-bold text-xs">
                      “
                    </span>
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Beacon</span>
                        <span className="text-[11px] text-muted">19 minutes ago</span>
                      </div>
                      <p className="mt-1 text-foreground leading-relaxed">
                        <span className="rounded bg-surface-2 px-1 py-0.5 font-medium text-foreground mr-1">
                          @Roger Dorn
                        </span>
                        It appears they looked at it yesterday. There are durability questions in the comments of{" "}
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-800 underline cursor-pointer">
                          <Check className="size-3" />
                          Quality Review #1839
                        </span>
                        .
                      </p>
                    </div>
                  </div>

                  {/* Comment 3: Rachel Yi */}
                  <div className="flex items-start gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-bold text-xs text-white">
                      RY
                    </span>
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-foreground">Rachel Yi</span>
                        <span className="text-[11px] text-muted">12 minutes ago</span>
                      </div>
                      <p className="mt-1 text-foreground leading-relaxed">
                        Durability fixes applied in latest branch! Submitting for client sign-off now.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Accordion (Screenshot 4) */}
            <div className="lg:col-span-5 space-y-4">
              <div
                className={cn(
                  "rounded-2xl border p-6 transition-all cursor-pointer",
                  activeAccordion === "workgraph"
                    ? "border-[#151617] bg-white shadow-sm"
                    : "border-border bg-[#f8f9fa] hover:bg-white"
                )}
                onClick={() =>
                  setActiveAccordion((curr) => (curr === "workgraph" ? "" : "workgraph"))
                }
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-[#151617]">Orbit Work Graph®</h3>
                  {activeAccordion === "workgraph" ? (
                    <ChevronUp className="size-4 text-muted" />
                  ) : (
                    <ChevronDown className="size-4 text-muted" />
                  )}
                </div>
                {activeAccordion === "workgraph" && (
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    Our proprietary relational model maps people, projects, goals, and conversations into a single connected graph, enabling AI agents to act with full institutional memory and enterprise-grade permission models.
                  </p>
                )}
              </div>

              <div
                className={cn(
                  "rounded-2xl border p-6 transition-all cursor-pointer",
                  activeAccordion === "multiplayer"
                    ? "border-[#151617] bg-white shadow-sm"
                    : "border-border bg-[#f8f9fa] hover:bg-white"
                )}
                onClick={() =>
                  setActiveAccordion((curr) => (curr === "multiplayer" ? "" : "multiplayer"))
                }
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-[#151617]">Multiplayer</h3>
                  {activeAccordion === "multiplayer" ? (
                    <ChevronUp className="size-4 text-muted" />
                  ) : (
                    <ChevronDown className="size-4 text-muted" />
                  )}
                </div>
                {activeAccordion === "multiplayer" && (
                  <p className="mt-3 text-xs leading-relaxed text-muted">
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
            <div className="flex items-center gap-2.5">
              <span className="relative flex size-6 shrink-0 items-center justify-center">
                <svg viewBox="0 0 32 32" className="size-full" fill="none" aria-hidden="true">
                  <circle cx="16" cy="9" r="4.6" fill="#f06a6a" />
                  <circle cx="8.5" cy="21.5" r="4.6" fill="#f06a6a" />
                  <circle cx="23.5" cy="21.5" r="4.6" fill="#f06a6a" />
                </svg>
              </span>
              <span className="text-[20px] font-bold tracking-tight text-white">Marichi Orbit</span>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-white/60">
              <Link href="/login" className="hover:text-white transition-colors">
                Team Workspace
              </Link>
              <Link href="/login" className="hover:text-white transition-colors">
                Client Portal (OTP)
              </Link>
              <Link href="/terms" className="hover:text-white transition-colors">
                Terms &amp; Privacy
              </Link>
              <span>&copy; {year ?? ""} Marichi Orbit, Inc. All rights reserved.</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
