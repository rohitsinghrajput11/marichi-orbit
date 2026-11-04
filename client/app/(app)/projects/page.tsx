"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, formatDate } from "@/components/ui";
import { CustomFieldInputs, HealthBadge } from "@/components/project/overview-tab";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BILLING_MODELS, HEALTH, PRIORITIES, PROJECT_STATUSES, type Client, type CustomFieldDef, type Project, type ProjectType, type RateCard, type Template, type User, type Workspace } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

const LIMIT = 25;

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
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [health, setHealth] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const workspaces = useApi<Workspace[]>("/workspaces");
  const { data, error, loading } = useApi<Paged<Project>>("/projects", { search, type, status, health, workspaceId, page, limit: LIMIT });

  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    setPage(1);
  };

  const workspaceName = (id: string) => workspaces.data?.find((w) => w._id === id)?.name ?? "—";
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Product and service projects you can access"
        actions={!me?.user.isExternal && <Button onClick={() => setCreating(true)}>New project</Button>}
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input placeholder="Search by name…" value={search} onChange={filter(setSearch)} />
        <Select value={type} onChange={filter(setType)} options={["product", "service"]} placeholder="All types" />
        <Select value={status} onChange={filter(setStatus)} options={PROJECT_STATUSES} placeholder="All statuses (not archived)" />
        <Select value={health} onChange={filter(setHealth)} options={HEALTH} placeholder="Any health" />
        <Select value={workspaceId} onChange={filter(setWorkspaceId)} options={(workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))} placeholder="All workspaces" />
      </div>

      <ErrorText error={error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Code", "Name", "Type", "Workspace", "Status", "Health", "Due"]} empty={data?.items.length === 0}>
          {data?.items.map((p) => (
            <tr key={p._id} className="hover:bg-surface-2/50">
              <Td className="font-mono text-xs text-muted">{p.code}</Td>
              <Td>
                <Link href={`/projects/${p._id}`} className="font-medium hover:text-accent">
                  {p.name}
                </Link>
              </Td>
              <Td>
                <Badge tone={p.type === "product" ? "blue" : "amber"}>{p.type}</Badge>
              </Td>
              <Td className="text-muted">{workspaceName(p.workspaceId)}</Td>
              <Td>{p.status && <Badge>{p.status}</Badge>}</Td>
              <Td>{p.health?.status ? <HealthBadge status={p.health.status} /> : <span className="text-muted">—</span>}</Td>
              <Td className="whitespace-nowrap">{formatDate(p.dueDate)}</Td>
            </tr>
          ))}
        </Table>
      )}

      {data && data.total > 0 && (
        <div className="mt-3 flex items-center justify-between text-muted">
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
    <Modal open={open} onClose={onClose} title="New project" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-md bg-surface-2 p-1">
          {(["product", "service"] as ProjectType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                setForm({ ...form, templateId: "", rateCardId: "" });
                setCustomFields({});
              }}
              className={`cursor-pointer rounded px-3 py-1.5 font-medium capitalize ${type === t ? "bg-surface shadow-sm" : "text-muted"}`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input value={form.name} onChange={set("name")} required autoFocus />
          </Field>
          <Field label="Workspace">
            <Select value={form.workspaceId} onChange={set("workspaceId")} required options={workspaces.filter((w) => w.status === "active").map((w) => ({ value: w._id, label: w.name }))} placeholder="Select workspace" />
          </Field>
          <Field label="Template (optional)">
            <Select value={form.templateId} onChange={set("templateId")} options={(templates.data ?? []).map((t) => ({ value: t._id, label: t.name }))} placeholder="No template" />
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={set("priority")} options={PRIORITIES} placeholder="Default" />
          </Field>
          <Field label="Project manager (optional)">
            <Select value={form.projectManagerId} onChange={set("projectManagerId")} options={internalUsers.map((u) => ({ value: u._id, label: u.name }))} placeholder="None" />
          </Field>
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={internalUsers.map((u) => ({ value: u._id, label: u.name }))} placeholder="Me" />
          </Field>
          <Field label={type === "service" ? "Start date" : "Start date (optional)"}>
            <Input type="date" value={form.startDate} onChange={set("startDate")} required={type === "service"} />
          </Field>
          <Field label={type === "service" ? "End date" : "Due date (optional)"}>
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} required={type === "service"} />
          </Field>
        </div>

        {type === "service" ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label="Client">
              <Select value={form.clientId} onChange={set("clientId")} required options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} placeholder="Select client" />
            </Field>
            <Field label="SOW ID">
              <Input value={form.sowId} onChange={set("sowId")} required />
            </Field>
            <Field label="Billing model">
              <Select value={form.billingModel} onChange={set("billingModel")} required options={BILLING_MODELS} placeholder="Select model" />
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
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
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
          <div className="border-t pt-4">
            <CustomFieldInputs defs={fieldDefs.data ?? []} values={customFields} onChange={setCustomFields} users={internalUsers} />
          </div>
        )}

        <label className="flex items-center gap-2">
          <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} />
          <span>Restricted project</span>
          <span className="text-xs text-muted">Only explicitly added members can see it</span>
        </label>

        <Field label="Description">
          <Textarea value={form.description} onChange={set("description")} />
        </Field>

        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Creating…" : "Create project"}</Button>
        </div>
      </form>
    </Modal>
  );
}
