"use client";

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
import { TimeTab } from "@/components/project/time-tab";
import { WorkItemsTab } from "@/components/project/work-items-tab";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Tabs, Textarea, toDateInput } from "@/components/ui";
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

const PRODUCT_TABS = ["overview", "work_items", "backlog", "board", "sprints", "roadmap", "milestones", "releases", "risks", "issues", "members", "files", "time", "budget", "status_reports"];
const SERVICE_TABS = ["overview", "work_items", "board", "milestones", "change_requests", "risks", "issues", "members", "files", "time", "budget", "status_reports"];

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
  budget: BudgetTab,
  status_reports: StatusReportsTab,
};

const TAB_LABELS: Record<string, string> = { work_items: "Work items", change_requests: "Change requests", status_reports: "Status reports" };

export function ProjectView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { me } = useAuth();
  const { data: project, error, loading, setData } = useApi<Project>(`/projects/${id}`);
  const permissions = useApi<string[]>(me?.user.isExternal === false ? "/admin/my-permissions" : null, { scopeType: "project", scopeId: id });
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const action = useAction();

  if (loading && !project) return <Spinner />;
  if (error && !project) return <ErrorText error={error} />;
  if (!project) return null;

  const limited = !project.status;
  const internal = !me?.user.isExternal;
  const archived = project.status === "archived";
  const tabs = (project.type === "product" ? PRODUCT_TABS : SERVICE_TABS).filter((t) => internal || !["budget", "time"].includes(t));
  const Current = TAB_COMPONENTS[tab] ?? OverviewTab;

  const toggleArchive = () => {
    if (!confirm(archived ? "Unarchive this project?" : "Archive this project? It will be hidden from the default list.")) return;
    action.run(async () => setData(await api<Project>(`/projects/${id}/${archived ? "unarchive" : "archive"}`, { method: "POST" })));
  };

  return (
    <div className="space-y-6">
      {/* Asana Project Breadcrumb & Header */}
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs text-muted">
          <Link href="/projects" className="hover:text-foreground transition-colors font-medium">
            Projects
          </Link>
          <span>/</span>
          <span className="font-mono text-[11px]">{project.code}</span>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-5">
          <div className="flex items-start gap-3.5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f06a6a] to-[#ff8474] text-white shadow-xs">
              <span className="text-base font-bold">{project.name.charAt(0).toUpperCase()}</span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{project.name}</h1>
                <Badge tone={project.type === "product" ? "blue" : "amber"}>{project.type}</Badge>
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

          {internal && !limited && (
            <div className="flex items-center gap-2">
              {!archived && (
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setCloning(true)}>
                Clone
              </Button>
              <Button variant="secondary" size="sm" onClick={toggleArchive} disabled={action.busy}>
                {archived ? "Unarchive" : "Archive"}
              </Button>
            </div>
          )}
        </div>
      </div>

      <ErrorText error={action.error} />

      <Tabs tabs={tabs.map((t) => ({ value: t, label: TAB_LABELS[t] ?? t.charAt(0).toUpperCase() + t.slice(1) }))} value={tab} onChange={setTab} />
      <Current key={`${tab}-${project._id}`} project={project} />

      {editing && <EditProjectModal project={project} permissions={permissions.data ?? []} onClose={() => setEditing(false)} onSaved={(p) => setData({ ...project, ...p })} />}
      {cloning && <CloneModal project={project} onClose={() => setCloning(false)} onCloned={(p) => router.push(`/projects/${p._id}`)} />}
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
  const users = useApi<Paged<User>>("/users", { limit: 100, status: "active" });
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
          <div />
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
