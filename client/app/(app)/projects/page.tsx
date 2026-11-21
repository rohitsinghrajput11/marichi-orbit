"use client";

import { Calendar, LayoutGrid, List, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ExportButton, ImportModal } from "@/components/import-modal";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, cn, formatDate } from "@/components/ui";
import { CustomFieldInputs, HealthBadge } from "@/components/project/overview-tab";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BILLING_MODELS, HEALTH, PRIORITIES, PROJECT_STATUSES, type Client, type CustomFieldDef, type Project, type ProjectType, type RateCard, type Template, type User, type Workspace } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

const LIMIT = 24;

const PROJECT_TILE_COLORS = [
  "from-rose-500 to-rose-600",
  "from-blue-500 to-blue-600",
  "from-amber-500 to-amber-600",
  "from-emerald-500 to-emerald-600",
  "from-purple-500 to-purple-600",
  "from-teal-500 to-teal-600",
  "from-indigo-500 to-indigo-600",
];

function projectGradient(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash << 5) - hash + id.charCodeAt(i);
  return PROJECT_TILE_COLORS[Math.abs(hash) % PROJECT_TILE_COLORS.length];
}

function quarterOptions() {
  const year = new Date().getFullYear();
  const result: string[] = [];
  for (let y = year - 1; y <= year + 2; y++) for (let q = 1; q <= 4; q++) result.push(`${y}-Q${q}`);
  return result;
}

function currentQuarter() {
  const now = new Date();
  return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
}

export default function ProjectsPage() {
  const { me } = useAuth();
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [health, setHealth] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const workspaces = useApi<Workspace[]>("/workspaces");
  const { data, error, loading, reload } = useApi<Paged<Project>>("/projects", { search, type, status, health, workspaceId, page, limit: LIMIT });

  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    setPage(1);
  };

  const workspaceName = (id: string) => workspaces.data?.find((w) => w._id === id)?.name ?? "—";
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="All product lines and client delivery projects you have access to."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-border bg-surface p-0.5 shadow-xs">
              <button
                onClick={() => setViewMode("grid")}
                className={cn(
                  "flex size-7.5 items-center justify-center rounded-md text-xs font-medium transition-colors",
                  viewMode === "grid" ? "bg-surface-2 text-foreground font-semibold shadow-xs" : "text-muted hover:text-foreground",
                )}
                title="Grid view"
                aria-label="Grid view"
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                onClick={() => setViewMode("table")}
                className={cn(
                  "flex size-7.5 items-center justify-center rounded-md text-xs font-medium transition-colors",
                  viewMode === "table" ? "bg-surface-2 text-foreground font-semibold shadow-xs" : "text-muted hover:text-foreground",
                )}
                title="List view"
                aria-label="List view"
              >
                <List className="size-4" />
              </button>
            </div>
            {!me?.user.isExternal && <ExportButton kind="projects" />}
            {!me?.user.isExternal && (
              <Button onClick={() => setImporting(true)} variant="secondary">
                <Upload className="size-4" />
                <span>Bulk upload</span>
              </Button>
            )}
            {!me?.user.isExternal && (
              <Button onClick={() => setCreating(true)} variant="accent">
                <Plus className="size-4 stroke-[2.5]" />
                <span>New project</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input placeholder="Search projects…" value={search} onChange={filter(setSearch)} />
        <Select value={type} onChange={filter(setType)} options={["product", "service"]} placeholder="All types" />
        <Select value={status} onChange={filter(setStatus)} options={PROJECT_STATUSES} placeholder="All statuses" />
        <Select value={health} onChange={filter(setHealth)} options={HEALTH} placeholder="Any health" />
        <Select value={workspaceId} onChange={filter(setWorkspaceId)} options={(workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))} placeholder="All workspaces" />
      </div>

      <ErrorText error={error} />

      {loading && !data ? (
        <Spinner />
      ) : data?.items.length === 0 ? (
        <Card className="p-12 text-center">
          <Empty text="No projects found matching these filters." />
        </Card>
      ) : viewMode === "grid" ? (
        /* Project Cards Grid matching Asana & Landing Page */
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data?.items.map((p) => (
            <Link
              key={p._id}
              href={`/projects/${p._id}`}
              className="group flex flex-col justify-between rounded-2xl border border-border/80 bg-surface p-5 shadow-xs transition-all hover:border-accent/60 hover:shadow-card hover:-translate-y-0.5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className={cn("flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-xs font-bold text-xs", projectGradient(p._id))}>
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", p.type === "product" ? "bg-accent-soft text-accent-ink" : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300")}>
                      {p.type}
                    </span>
                    {p.health?.status ? <HealthBadge status={p.health.status} /> : p.status ? <Badge>{p.status}</Badge> : null}
                  </div>
                </div>

                <div className="mt-4">
                  <div className="font-mono text-[11px] text-muted">{p.code}</div>
                  <h3 className="mt-0.5 truncate text-[15px] font-semibold text-foreground group-hover:text-accent transition-colors">
                    {p.name}
                  </h3>
                  {p.description && <p className="mt-1 line-clamp-2 text-xs text-muted leading-relaxed">{p.description}</p>}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-3 text-xs text-muted">
                <span className="truncate max-w-[120px] font-medium">{workspaceName(p.workspaceId)}</span>
                {p.dueDate && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Calendar className="size-3 text-muted/70" />
                    {formatDate(p.dueDate)}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        /* Asana Project List / Table View */
        <Table head={["Code", "Name", "Type", "Workspace", "Status", "Health", "Due"]} empty={data?.items.length === 0}>
          {data?.items.map((p) => (
            <tr key={p._id} className="hover:bg-surface-2/50 transition-colors">
              <Td className="font-mono text-xs text-muted">{p.code}</Td>
              <Td>
                <Link href={`/projects/${p._id}`} className="font-medium text-foreground hover:text-accent transition-colors">
                  {p.name}
                </Link>
              </Td>
              <Td>
                <Badge tone={p.type === "product" ? "blue" : "amber"}>{p.type}</Badge>
              </Td>
              <Td className="text-muted">{workspaceName(p.workspaceId)}</Td>
              <Td>{p.status && <Badge>{p.status}</Badge>}</Td>
              <Td>{p.health?.status ? <HealthBadge status={p.health.status} /> : <span className="text-muted">—</span>}</Td>
              <Td className="whitespace-nowrap tabular-nums">{formatDate(p.dueDate)}</Td>
            </tr>
          ))}
        </Table>
      )}

      {data && data.total > 0 && (
        <div className="mt-4 flex items-center justify-between text-xs text-muted">
          <span>
            {data.total} project{data.total === 1 ? "" : "s"} · page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      <NewProjectModal open={creating} onClose={() => setCreating(false)} workspaces={workspaces.data ?? []} />
      <ImportModal kind="projects" open={importing} onClose={() => setImporting(false)} onDone={reload} />
    </div>
  );
}

function NewProjectModal({ open, onClose, workspaces }: { open: boolean; onClose: () => void; workspaces: Workspace[] }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [type, setType] = useState<ProjectType>("product");
  const [form, setForm] = useState({
    name: "",
    workspaceId: "",
    templateId: "",
    description: "",
    priority: "",
    projectManagerId: "",
    ownerId: "",
    startDate: "",
    dueDate: "",
    clientId: "",
    sowId: "",
    billingModel: "",
    contractValue: "",
    currency: "INR",
    budgetHours: "",
    budgetAmount: "",
    rateCardId: "",
    productLine: "",
    releaseVersion: "",
    targetQuarter: currentQuarter(),
    releaseCadence: "",
  });
  const [restricted, setRestricted] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});

  const templates = useApi<Template[]>(open ? "/templates" : null, { projectType: type, status: "active" });
  const clients = useApi<Client[]>(open && type === "service" ? "/clients" : null, { status: "active" });
  const users = useApi<Paged<User>>(open ? "/users" : null, { limit: 100, status: "active" });
  const rateCards = useApi<RateCard[]>(open && type === "service" ? "/rate-cards" : null);
  const fieldDefs = useApi<CustomFieldDef[]>(open ? "/projects/custom-fields" : null, { type });

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = {
        name: form.name,
        type,
        workspaceId: form.workspaceId,
        templateId: form.templateId || undefined,
        description: form.description || undefined,
        priority: form.priority || undefined,
        projectManagerId: form.projectManagerId || undefined,
        ownerId: form.ownerId || undefined,
        startDate: form.startDate || undefined,
        dueDate: form.dueDate || undefined,
        restricted: restricted || undefined,
        customFields: Object.keys(customFields).length ? customFields : undefined,
      };
      if (type === "service") {
        body.clientId = form.clientId;
        body.serviceDetails = {
          sowId: form.sowId,
          billingModel: form.billingModel,
          contractValue: form.contractValue,
          currency: form.currency || undefined,
          budgetHours: form.budgetHours ? Number(form.budgetHours) : undefined,
          budgetAmount: form.budgetAmount || undefined,
          rateCardId: form.rateCardId || undefined,
        };
      } else {
        body.productDetails = { productLine: form.productLine, releaseVersion: form.releaseVersion, targetQuarter: form.targetQuarter, releaseCadence: form.releaseCadence || undefined };
      }
      const project = await api<Project>("/projects", { body });
      router.push(`/projects/${project._id}`);
    });
  };

  const internalUsers = (users.data?.items ?? []).filter((u) => !u.isExternal);

  return (
    <Modal open={open} onClose={onClose} title="Create new project" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-1">
          {(["product", "service"] as ProjectType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                setForm({ ...form, templateId: "", rateCardId: "" });
                setCustomFields({});
              }}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-all ${type === t ? "bg-surface shadow-xs text-foreground" : "text-muted hover:text-foreground"}`}
            >
              {t} project
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project name">
            <Input value={form.name} onChange={set("name")} required autoFocus placeholder="e.g. Website Redesign" />
          </Field>
          <Field label="Workspace">
            <Select value={form.workspaceId} onChange={set("workspaceId")} required options={workspaces.filter((w) => w.status === "active").map((w) => ({ value: w._id, label: w.name }))} placeholder="Select workspace" />
          </Field>
          <Field label="Template (optional)">
            <Select value={form.templateId} onChange={set("templateId")} options={(templates.data ?? []).map((t) => ({ value: t._id, label: t.name }))} placeholder="Blank project" />
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={set("priority")} options={PRIORITIES} placeholder="Default priority" />
          </Field>
          <Field label="Project manager (optional)">
            <Select value={form.projectManagerId} onChange={set("projectManagerId")} options={internalUsers.map((u) => ({ value: u._id, label: u.name }))} placeholder="Assign project manager" />
          </Field>
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={internalUsers.map((u) => ({ value: u._id, label: u.name }))} placeholder="Select owner" />
          </Field>
          <Field label={type === "service" ? "Start date" : "Start date (optional)"}>
            <Input type="date" value={form.startDate} onChange={set("startDate")} required={type === "service"} />
          </Field>
          <Field label={type === "service" ? "End date" : "Due date (optional)"}>
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} required={type === "service"} />
          </Field>
        </div>

        {type === "service" ? (
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <Field label="Client">
              <Select value={form.clientId} onChange={set("clientId")} required options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} placeholder="Select client" />
            </Field>
            <Field label="SOW ID">
              <Input value={form.sowId} onChange={set("sowId")} required />
            </Field>
            <Field label="Billing model">
              <Select value={form.billingModel} onChange={set("billingModel")} required options={BILLING_MODELS} placeholder="Select billing model" />
            </Field>
            <Field label="Contract value">
              <Input type="number" min="0" step="0.01" value={form.contractValue} onChange={set("contractValue")} required />
            </Field>
            <Field label="Currency">
              <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} maxLength={3} pattern="[A-Z]{3}" />
            </Field>
            <Field label="Budget hours (optional)">
              <Input type="number" min="0" step="0.5" value={form.budgetHours} onChange={set("budgetHours")} />
            </Field>
            <Field label="Budget amount (optional)">
              <Input type="number" min="0" step="0.01" value={form.budgetAmount} onChange={set("budgetAmount")} />
            </Field>
            {(rateCards.data ?? []).length > 0 && (
              <Field label="Rate card (optional)">
                <Select value={form.rateCardId} onChange={set("rateCardId")} options={(rateCards.data ?? []).filter((r) => r.status === "active").map((r) => ({ value: r._id, label: `${r.name} (${r.currency})` }))} placeholder="None" />
              </Field>
            )}
          </div>
        ) : (
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <Field label="Product line">
              <Input value={form.productLine} onChange={set("productLine")} required />
            </Field>
            <Field label="Release version">
              <Input value={form.releaseVersion} onChange={set("releaseVersion")} placeholder="1.0" required />
            </Field>
            <Field label="Target quarter">
              <Select value={form.targetQuarter} onChange={set("targetQuarter")} options={quarterOptions().map((q) => ({ value: q, label: q }))} />
            </Field>
            <Field label="Release cadence (optional)">
              <Input value={form.releaseCadence} onChange={set("releaseCadence")} placeholder="e.g. Every 2 weeks" />
            </Field>
          </div>
        )}

        {(fieldDefs.data ?? []).length > 0 && (
          <div className="border-t border-border pt-4">
            <CustomFieldInputs defs={fieldDefs.data ?? []} values={customFields} onChange={setCustomFields} users={internalUsers} />
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} />
          <span className="text-xs font-medium text-foreground">Restricted project</span>
          <span className="text-xs text-muted">(Only explicitly added members can see it)</span>
        </label>

        <Field label="Description (optional)">
          <Textarea value={form.description} onChange={set("description")} placeholder="Add project overview or goals…" />
        </Field>

        <ErrorText error={error} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} variant="accent">{busy ? "Creating…" : "Create project"}</Button>
        </div>
      </form>
    </Modal>
  );
}
