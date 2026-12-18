"use client";

import { ArrowLeft, ChevronDown, Share2, SlidersHorizontal, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { BacklogTab } from "@/components/project/backlog-tab";
import { BoardTab } from "@/components/project/board-tab";
import { BudgetTab } from "@/components/project/budget-tab";
import { ChangeRequestsTab } from "@/components/project/change-requests-tab";
import { FilesTab } from "@/components/project/files-tab";
import { IssuesTab } from "@/components/project/issues-tab";
import { MembersTab } from "@/components/project/members-tab";
import { MilestonesTab } from "@/components/project/milestones-tab";
import { CustomFieldInputs, HealthBadge, OverviewTab } from "@/components/project/overview-tab";
import { ReleasesTab } from "@/components/project/releases-tab";
import { RoadmapTab } from "@/components/project/roadmap-tab";
import { RisksTab } from "@/components/project/risks-tab";
import { SprintsTab } from "@/components/project/sprints-tab";
import { StatusReportsTab } from "@/components/project/status-reports-tab";
import { ExpensesTab } from "@/components/project/expenses-tab";
import { TimeTab } from "@/components/project/time-tab";
import { TimelineTab } from "@/components/project/timeline-tab";
import { WorkItemsTab, useProjectMembers } from "@/components/project/work-items-tab";
import { Badge, Button, ConfirmModal, ErrorText, Field, Input, Modal, Select, Spinner, Tabs, Textarea, cn, toDateInput } from "@/components/ui";
import { api, money, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BILLING_MODELS, HEALTH, PRIORITIES, type Project, type RateCard, type User } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

const TRANSITIONS: Record<string, string[]> = {
  draft: ["planned", "cancelled"],
  planned: ["draft", "active", "on_hold", "cancelled"],
  active: ["on_hold", "completed", "cancelled"],
  on_hold: ["active", "cancelled"],
  completed: ["active"],
  cancelled: [],
  archived: [],
};

const PRODUCT_TABS = ["overview", "work_items", "backlog", "board", "timeline", "sprints", "roadmap", "milestones", "releases", "risks", "issues", "members", "files", "time", "expenses", "budget", "status_reports"];
const SERVICE_TABS = ["overview", "work_items", "board", "timeline", "milestones", "change_requests", "risks", "issues", "members", "files", "time", "expenses", "budget", "status_reports"];

const TAB_COMPONENTS: Record<string, (props: { project: Project }) => React.ReactNode> = {
  overview: OverviewTab,
  work_items: WorkItemsTab,
  backlog: BacklogTab,
  roadmap: RoadmapTab,
  board: BoardTab,
  sprints: SprintsTab,
  milestones: MilestonesTab,
  releases: ReleasesTab,
  change_requests: ChangeRequestsTab,
  risks: RisksTab,
  issues: IssuesTab,
  members: MembersTab,
  files: FilesTab,
  time: TimeTab,
  timeline: TimelineTab,
  expenses: ExpensesTab,
  budget: BudgetTab,
  status_reports: StatusReportsTab,
};

const TAB_LABELS: Record<string, string> = { work_items: "Work items", change_requests: "Change requests", status_reports: "Status reports" };

export function ProjectView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { me, hasRole } = useAuth();
  const { data: project, error, loading, setData } = useApi<Project>(`/projects/${id}`);
  const permissions = useApi<string[]>(me?.user.isExternal === false ? "/admin/my-permissions" : null, { scopeType: "project", scopeId: id });
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [starred, setStarred] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{ title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void } | null>(null);
  const action = useAction();
  const members = useProjectMembers(id);

  if (loading && !project) return <Spinner />;
  if (error && !project) return <ErrorText error={error} />;
  if (!project) return null;

  const limited = !project.status;
  const internal = !me?.user.isExternal;
  const archived = project.status === "archived";
  const tabs = (project.type === "product" ? PRODUCT_TABS : SERVICE_TABS).filter((t) => internal || !["budget", "time", "expenses"].includes(t));
  const Current = TAB_COMPONENTS[tab] ?? OverviewTab;

  const toggleArchive = () => {
    setConfirmDialog({
      title: archived ? "Unarchive project" : "Archive project",
      message: archived ? "This project will become visible again in the default list." : "This project will be hidden from the default list. You can unarchive it later.",
      confirmLabel: archived ? "Unarchive" : "Archive",
      onConfirm: () => action.run(async () => setData(await api<Project>(`/projects/${id}/${archived ? "unarchive" : "archive"}`, { method: "POST" }))),
    });
  };

  const deleteAllTasks = () => {
    setConfirmDialog({
      title: "Delete all tasks",
      message: `This will permanently delete every task, comment and time log in "${project?.name}". This cannot be undone.`,
      confirmLabel: "Yes, delete all",
      danger: true,
      onConfirm: () => action.run(async () => {
        const result = await api<{ deleted: number }>(`/projects/${id}/work-items/all`, { method: "DELETE" });
        setData({ ...project!, summary: { milestones: project!.summary?.milestones ?? 0, openItems: 0, overdueItems: 0 } });
        setConfirmDialog({ title: "Done", message: `${result.deleted} task${result.deleted === 1 ? "" : "s"} deleted successfully.`, confirmLabel: "OK", onConfirm: () => {} });
      }),
    });
  };

  const memberInitials = (name: string) => {
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const AVATAR_COLORS = [
    "bg-amber-500",
    "bg-blue-500",
    "bg-emerald-500",
    "bg-purple-500",
    "bg-rose-500",
  ];

  return (
    <div className="space-y-6">
      {/* Project Header matching Landing Page Mockup */}
      <div className="rounded-2xl border border-border/80 bg-surface p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between text-xs text-muted">
          <div className="flex items-center gap-2">
            <button onClick={() => router.back()} className="flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer" title="Go back">
              <ArrowLeft className="size-3.5" />
              <span>Back</span>
            </button>
            <span className="opacity-40">/</span>
            <Link href="/projects" className="hover:text-foreground transition-colors font-medium">
              Projects
            </Link>
            <span className="opacity-40">/</span>
            <span className="font-mono text-[11px] font-semibold">{project.code}</span>
          </div>
          <button
            onClick={() => setStarred(!starred)}
            className="flex items-center gap-1.5 text-xs text-muted hover:text-amber-500 transition-colors cursor-pointer"
            title="Star project"
          >
            <Star className={cn("size-3.5 transition-colors", starred ? "fill-amber-400 text-amber-500" : "text-muted/60")} />
            <span>{starred ? "Starred" : "Star"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Coral Gradient Squircle Icon */}
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f06a6a] to-[#ff8474] text-white shadow-xs font-bold text-sm">
              {project.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-1.5">
                  {project.name}
                  <ChevronDown className="size-4 text-muted/60" />
                </h1>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    project.type === "product" ? "bg-accent-soft text-accent-ink" : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  )}
                >
                  {project.type === "product" ? "Product Track" : "Service Track"}
                </span>
                {project.status && <Badge>{project.status}</Badge>}
                {project.health?.status && <HealthBadge status={project.health.status} />}
                {project.priority && <Badge>{project.priority}</Badge>}
              </div>

              {project.summary && (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                  <span>{project.summary.openItems} open tasks</span>
                  <span>·</span>
                  <span className={project.summary.overdueItems > 0 ? "font-semibold text-danger" : ""}>
                    {project.summary.overdueItems} overdue
                  </span>
                  <span>·</span>
                  <span>{project.summary.milestones} milestones</span>
                  {project.description && (
                    <>
                      <span>·</span>
                      <span className="max-w-md truncate">{project.description}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Action Buttons & Member Stack matching Asana Landing Page */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Team Member Avatars Stack */}
            {members.length > 0 && (
              <div className="flex -space-x-1.5">
                {members.slice(0, 4).map((m, idx) => (
                  <span
                    key={m._id}
                    title={m.name}
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-surface shadow-xs",
                      AVATAR_COLORS[idx % AVATAR_COLORS.length]
                    )}
                  >
                    {memberInitials(m.name)}
                  </span>
                ))}
                {members.length > 4 && (
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary text-[9.5px] font-bold text-primary-foreground ring-2 ring-surface shadow-xs">
                    +{members.length - 4}
                  </span>
                )}
              </div>
            )}

            {/* Asana Pill Action Buttons */}
            <button
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href);
                setConfirmDialog({ title: "Copied!", message: "Project URL copied to clipboard.", confirmLabel: "OK", onConfirm: () => {} });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-all cursor-pointer shadow-xs"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </button>

            {internal && !limited && (
              <>
                {!archived && (
                  <button
                    onClick={() => setEditing(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-foreground hover:bg-surface-2 transition-all cursor-pointer"
                  >
                    <SlidersHorizontal className="size-3.5" />
                    <span>Customize</span>
                  </button>
                )}
                <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setCloning(true)}>
                  Clone
                </Button>
                <Button variant="secondary" size="sm" className="rounded-full" onClick={toggleArchive} disabled={action.busy}>
                  {archived ? "Unarchive" : "Archive"}
                </Button>
                {hasRole("SA", "OA") && (
                  <Button variant="danger" size="sm" className="rounded-full" onClick={deleteAllTasks} disabled={action.busy}>
                    <Trash2 className="size-3.5" />
                    Delete all tasks
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ErrorText error={action.error} />

      <Tabs tabs={tabs.map((t) => ({ value: t, label: TAB_LABELS[t] ?? t.charAt(0).toUpperCase() + t.slice(1) }))} value={tab} onChange={setTab} />
      <Current key={`${tab}-${project._id}`} project={project} />

      {editing && <EditProjectModal project={project} permissions={permissions.data ?? []} onClose={() => setEditing(false)} onSaved={(p) => setData({ ...project, ...p })} />}
      {cloning && <CloneModal project={project} onClose={() => setCloning(false)} onCloned={(p) => router.push(`/projects/${p._id}`)} />}
      <ConfirmModal
        open={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={confirmDialog?.onConfirm ?? (() => {})}
        title={confirmDialog?.title ?? ""}
        message={confirmDialog?.message ?? ""}
        confirmLabel={confirmDialog?.confirmLabel ?? "Confirm"}
        danger={confirmDialog?.danger}
      />
    </div>
  );
}

function EditProjectModal({ project, permissions, onClose, onSaved }: { project: Project; permissions: string[]; onClose: () => void; onSaved: (p: Project) => void }) {
  const { busy, error, run } = useAction();
  const sd = project.serviceDetails ?? {};
  const pd = project.productDetails ?? {};
  const has = (permission: string) => permissions.includes(permission);
  const canContract = has("contract.manage");
  const canBudget = has("budget.manage");
  const canRates = has("rate.manage");
  const canSettings = has("project.settings.manage");
  const service = project.type === "service";
  const initial = {
    name: project.name,
    description: project.description ?? "",
    priority: project.priority ?? "",
    startDate: toDateInput(project.startDate),
    dueDate: toDateInput(project.dueDate),
    status: project.status,
    health: project.health?.status ?? "",
    healthReason: project.health?.reason ?? "",
    ownerId: project.ownerId ?? "",
    sowId: sd.sowId ?? "",
    billingModel: sd.billingModel ?? "",
    contractValue: sd.contractValue !== undefined ? String(money(sd.contractValue) ?? "") : "",
    currency: sd.currency ?? "",
    budgetHours: sd.budgetHours !== undefined ? String(sd.budgetHours) : "",
    budgetAmount: sd.budgetAmount !== undefined ? String(money(sd.budgetAmount) ?? "") : "",
    rateCardId: sd.rateCardId ?? "",
    productLine: pd.productLine ?? "",
    releaseVersion: pd.releaseVersion ?? "",
    targetQuarter: pd.targetQuarter ?? "",
    releaseCadence: pd.releaseCadence ?? "",
  };
  const [form, setForm] = useState(initial);
  const [restricted, setRestricted] = useState(!!project.restricted);
  const [customFields, setCustomFields] = useState<Record<string, unknown>>(project.customFields ?? {});
  const [clientId, setClientId] = useState<string>(project.clientId ?? "");
  const users = useApi<Paged<User>>("/users", { limit: 500, status: "active" });
  const clientsList = useApi<{ _id: string; name: string }[]>("/clients");
  const rateCards = useApi<RateCard[]>(service && canRates ? "/rate-cards" : null, { projectId: project._id });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const changed = (key: keyof typeof form) => form[key] !== initial[key];
  const internalUsers = (users.data?.items ?? []).filter((u) => !u.isExternal);
  const defs = project.customFieldDefs ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = {
        name: form.name,
        description: form.description,
        priority: form.priority || undefined,
        startDate: form.startDate || undefined,
        dueDate: form.dueDate || undefined,
      };
      if (changed("ownerId") && form.ownerId) body.ownerId = form.ownerId;
      if (clientId !== (project.clientId ?? "")) body.clientId = clientId || undefined;
      if (form.status !== project.status) body.status = form.status;
      if (form.health && (form.health !== project.health?.status || form.healthReason !== (project.health?.reason ?? ""))) {
        body.health = { status: form.health, reason: form.healthReason || undefined };
      }
      if (canSettings && restricted !== !!project.restricted) body.restricted = restricted;
      if (canSettings && defs.length && JSON.stringify(customFields) !== JSON.stringify(project.customFields ?? {})) body.customFields = customFields;
      if (service) {
        const details: Record<string, unknown> = {};
        if (canContract && changed("sowId") && form.sowId) details.sowId = form.sowId;
        if (canContract && changed("billingModel") && form.billingModel) details.billingModel = form.billingModel;
        if (canContract && changed("contractValue") && form.contractValue) details.contractValue = form.contractValue;
        if (canContract && changed("currency") && form.currency) details.currency = form.currency;
        if (canBudget && changed("budgetHours") && form.budgetHours) details.budgetHours = Number(form.budgetHours);
        if (canBudget && changed("budgetAmount") && form.budgetAmount) details.budgetAmount = form.budgetAmount;
        if (canRates && changed("rateCardId") && form.rateCardId) details.rateCardId = form.rateCardId;
        if (Object.keys(details).length) body.serviceDetails = details;
      } else {
        const details: Record<string, unknown> = {};
        for (const key of ["productLine", "releaseVersion", "targetQuarter", "releaseCadence"] as const) {
          if (changed(key) && form[key]) details[key] = form[key];
        }
        if (Object.keys(details).length) body.productDetails = details;
      }
      onSaved(await api<Project>(`/projects/${project._id}`, { method: "PATCH", body }));
      onClose();
    });
  };

  return (
    <Modal open onClose={onClose} title="Edit project" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <Input value={form.name} onChange={set("name")} required />
        </Field>
        <Field label="Description">
          <Textarea value={form.description} onChange={set("description")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">
            <Select value={form.status} onChange={set("status")} options={[project.status, ...(TRANSITIONS[project.status] ?? [])]} />
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={set("priority")} options={PRIORITIES} placeholder="—" />
          </Field>
          <Field label="Start date">
            <Input type="date" value={form.startDate} onChange={set("startDate")} />
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} />
          </Field>
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={internalUsers.map((u) => ({ value: u._id, label: u.name }))} placeholder="—" />
          </Field>
          <Field label="Client" hint="Optional. Link this project to a client.">
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)} options={(clientsList.data ?? []).map((c) => ({ value: c._id, label: c.name }))} placeholder={clientsList.loading ? "Loading…" : "— None —"} />
          </Field>
          <Field label="Health">
            <Select value={form.health} onChange={set("health")} options={HEALTH} placeholder="Not set" />
          </Field>
          <Field label="Health reason">
            <Input value={form.healthReason} onChange={set("healthReason")} disabled={!form.health} />
          </Field>
        </div>

        {service && (canContract || canBudget || canRates) && (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            {canContract && (
              <>
                <Field label="SOW ID">
                  <Input value={form.sowId} onChange={set("sowId")} />
                </Field>
                <Field label="Billing model">
                  <Select value={form.billingModel} onChange={set("billingModel")} options={BILLING_MODELS} placeholder="—" />
                </Field>
                <Field label="Contract value">
                  <Input type="number" min="0" step="0.01" value={form.contractValue} onChange={set("contractValue")} />
                </Field>
                <Field label="Currency">
                  <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} maxLength={3} pattern="[A-Z]{3}" />
                </Field>
              </>
            )}
            {canBudget && (
              <>
                <Field label="Budget hours">
                  <Input type="number" min="0" step="0.5" value={form.budgetHours} onChange={set("budgetHours")} />
                </Field>
                <Field label="Budget amount">
                  <Input type="number" min="0" step="0.01" value={form.budgetAmount} onChange={set("budgetAmount")} />
                </Field>
              </>
            )}
            {canRates && (
              <Field label="Rate card">
                <Select value={form.rateCardId} onChange={set("rateCardId")} options={(rateCards.data ?? []).filter((r) => r.status === "active").map((r) => ({ value: r._id, label: `${r.name} (${r.currency})` }))} placeholder="None" />
              </Field>
            )}
          </div>
        )}

        {!service && (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label="Product line">
              <Input value={form.productLine} onChange={set("productLine")} />
            </Field>
            <Field label="Release version">
              <Input value={form.releaseVersion} onChange={set("releaseVersion")} />
            </Field>
            <Field label="Target quarter" hint="YYYY-Q1..Q4">
              <Input value={form.targetQuarter} onChange={set("targetQuarter")} pattern="[0-9]{4}-Q[1-4]" />
            </Field>
            <Field label="Release cadence">
              <Input value={form.releaseCadence} onChange={set("releaseCadence")} />
            </Field>
          </div>
        )}

        {canSettings && (
          <div className="space-y-4 border-t pt-4">
            {defs.length > 0 && <CustomFieldInputs defs={defs} values={customFields} onChange={setCustomFields} users={internalUsers} />}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} />
              <span>Restricted project</span>
              <span className="text-xs text-muted">Only explicitly added members can see it</span>
            </label>
          </div>
        )}

        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function CloneModal({ project, onClose, onCloned }: { project: Project; onClose: () => void; onCloned: (p: Project) => void }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(`${project.name} (copy)`);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => onCloned(await api<Project>(`/projects/${project._id}/clone`, { body: { name } })));
  };

  return (
    <Modal open onClose={onClose} title="Clone project">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">Copies milestones and work items (not client requests) into a new draft project.</p>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Cloning…" : "Clone"}</Button>
        </div>
      </form>
    </Modal>
  );
}
