import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { createClient, listClients, updateClient } from "../clients/client.service.js";
import { createClientSchema, updateClientSchema } from "../clients/client.validation.js";
import { Project } from "../projects/project.model.js";
import { createProject, sanitizeProject, updateProject, validateCustomFields, validateTypeDetails } from "../projects/project.service.js";
import { createProjectSchema, updateProjectSchema } from "../projects/project.validation.js";
import { authorize, can, loadVisibleProject, matchingGrants, visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { TIER_SCOPES } from "../roles/roles.data.js";
import { resolveScope } from "../roles/roles.service.js";
import { Role } from "../roles/role.model.js";
import { Team } from "../teams/team.model.js";
import { inviteUser } from "../users/user.service.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { ALLOWED_PARENTS, TRANSITIONS, createWorkItem, updateWorkItem, xlsxRows } from "../work-items/work-item.service.js";
import { Workspace } from "../workspaces/workspace.model.js";

const MAX_ROWS = 500;

export type Kind = "clients" | "projects" | "users" | "tasks";

type Column = { header: string; required: string; note: string; example: string };

type Body = { csv?: string; xlsx?: string; dryRun: boolean; sendInvites: boolean };

const ID_COLUMN: Column = { header: "ID", required: "No", note: "Leave empty for new rows. Filled in exports; keep it to update that record instead of creating a new one", example: "" };

const COLUMNS: Record<Kind, Column[]> = {
  clients: [
    { header: "Name", required: "Yes", note: "Client name, must be unique", example: "Acme Corp" },
    { header: "Company Name", required: "No", note: "Legal company name", example: "Acme Technologies Pvt Ltd" },
    { header: "Email", required: "No", note: "Portal login email for new clients", example: "billing@acme.com" },
    { header: "Billing Address", required: "No", note: "", example: "12 MG Road, Bengaluru" },
    { header: "Tax ID", required: "No", note: "GST / VAT number", example: "29ABCDE1234F1Z5" },
    { header: "Contact Name", required: "No", note: "Primary contact person", example: "Priya Sharma" },
    { header: "Contact Email", required: "No", note: "Used as login email when Email is empty", example: "priya@acme.com" },
    { header: "Contact Phone", required: "No", note: "", example: "+91 98765 43210" },
    { header: "Contact Title", required: "No", note: "", example: "Head of Marketing" },
    { header: "Contract ID", required: "No", note: "Unique contract reference", example: "SOW-2026-01" },
    { header: "Contract Title", required: "No", note: "Required if Contract ID is filled", example: "Website Redesign Agreement" },
    { header: "Billing Model", required: "No", note: "fixed_price, time_and_material, retainer or milestone_based", example: "fixed_price" },
    { header: "Contract Value", required: "No", note: "Number, up to 2 decimals", example: "500000" },
    { header: "Currency", required: "No", note: "3-letter code", example: "INR" },
    { header: "Start Date", required: "No", note: "YYYY-MM-DD or DD/MM/YYYY", example: "2026-01-01" },
    { header: "End Date", required: "No", note: "YYYY-MM-DD or DD/MM/YYYY", example: "2026-12-31" },
    ID_COLUMN,
  ],
  projects: [
    { header: "Name", required: "Yes", note: "Project name", example: "Acme Website Redesign" },
    { header: "Type", required: "Yes", note: "product or service. Cannot be changed by upload", example: "service" },
    { header: "Workspace", required: "Yes*", note: "Workspace name. Optional when only one workspace exists", example: "Delivery" },
    { header: "Code", required: "No", note: "Like SVC-010. Generated when empty", example: "" },
    { header: "Description", required: "No", note: "", example: "Full redesign of the marketing site" },
    { header: "Priority", required: "No", note: "critical, high, medium or low", example: "high" },
    { header: "Status", required: "No", note: "New projects: draft or planned", example: "planned" },
    { header: "Start Date", required: "Service", note: "YYYY-MM-DD", example: "2026-12-01" },
    { header: "Due Date", required: "Service", note: "YYYY-MM-DD", example: "2027-03-31" },
    { header: "Owner Email", required: "No", note: "Internal user email. Defaults to you", example: "" },
    { header: "Project Manager Email", required: "No", note: "Internal user email", example: "" },
    { header: "Client", required: "Service", note: "Existing client name. Service projects only", example: "Acme Corp" },
    { header: "SOW ID", required: "Service", note: "", example: "SOW-2026-14" },
    { header: "Billing Model", required: "Service", note: "fixed_price, time_and_material, retainer or milestone_based", example: "fixed_price" },
    { header: "Contract Value", required: "Service", note: "Number, up to 2 decimals", example: "500000" },
    { header: "Currency", required: "No", note: "3-letter code, e.g. INR, USD", example: "INR" },
    { header: "Budget Hours", required: "No", note: "", example: "400" },
    { header: "Budget Amount", required: "No", note: "", example: "450000" },
    { header: "Product Line", required: "Product", note: "Product projects only", example: "" },
    { header: "Release Version", required: "Product", note: "Product projects only", example: "" },
    { header: "Target Quarter", required: "Product", note: "Like 2027-Q1. Product projects only", example: "" },
    { header: "Release Cadence", required: "No", note: "Product projects only", example: "" },
    ID_COLUMN,
  ],
  tasks: [
    { header: "Title", required: "Yes", note: "Task title", example: "Design the homepage" },
    { header: "Type", required: "No", note: "task, bug, story, epic, deliverable… Default task. Cannot be changed by upload", example: "task" },
    { header: "Status", required: "No", note: "New tasks: backlog or todo. Existing: any allowed next status", example: "todo" },
    { header: "Priority", required: "No", note: "critical, high, medium or low", example: "high" },
    { header: "Assignee Email", required: "No", note: "Project member's email. Write - to unassign", example: "dev@company.com" },
    { header: "Start Date", required: "No", note: "YYYY-MM-DD", example: "2026-12-01" },
    { header: "Due Date", required: "Service", note: "YYYY-MM-DD. Required on service projects", example: "2026-12-10" },
    { header: "Estimate Hours", required: "No", note: "", example: "8" },
    { header: "Story Points", required: "No", note: "", example: "3" },
    { header: "Visibility", required: "No", note: "internal or shared (shared is visible to the client)", example: "internal" },
    { header: "Labels", required: "No", note: "Comma separated", example: "frontend, ui" },
    { header: "Parent Key", required: "No", note: "Key of an existing parent item, e.g. PRD-001-4. New rows only", example: "" },
    { header: "Description", required: "No", note: "", example: "" },
    { header: "Key", required: "No", note: "Filled in exports for reference. Ignored on upload", example: "" },
    ID_COLUMN,
  ],
  users: [
    { header: "Name", required: "Yes", note: "Full name", example: "Rahul Verma" },
    { header: "Email", required: "Yes", note: "Work email. Existing users are only added to the Team", example: "rahul@company.com" },
    { header: "Role", required: "Yes*", note: "Role code. Organization-wide: OA, EX, FN, AUD, SEC. Workspace or client: PG, AM. Project: PM, PD, TL, TM. Not needed when only adding an existing user to a team", example: "TM" },
    { header: "Scope", required: "No", note: "organization, workspace, client or project. Worked out from the role when empty", example: "project" },
    { header: "Scope Name", required: "Yes*", note: "Workspace name, client name or project code. Needed for all roles except organization-wide ones", example: "SVC-001" },
    { header: "Designation", required: "No", note: "", example: "Frontend Developer" },
    { header: "Department", required: "No", note: "", example: "Engineering" },
    { header: "Team", required: "No", note: "Team name. Created when it does not exist", example: "Web Team" },
    { header: "Team Lead", required: "No", note: "yes to make this person the team lead", example: "no" },
  ],
};

const SHEET: Record<Kind, string> = { clients: "Clients", projects: "Projects", users: "Users", tasks: "Tasks" };

const key = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

function normalizeDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const dmy = value.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
  if (dmy && dmy[1] && dmy[2] && dmy[3]) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const ymd = value.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})$/);
  if (ymd && ymd[1] && ymd[2] && ymd[3]) return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  return value;
}

async function readRows(body: { csv?: string; xlsx?: string }) {
  const raw = body.xlsx ? await xlsxRows(body.xlsx) : (parse(body.csv ?? "", { columns: true, skip_empty_lines: true, trim: true, bom: true }) as Record<string, string>[]);
  if (raw.length === 0) throw new HttpError(400, "The file has no data rows");
  if (raw.length > MAX_ROWS) throw new HttpError(400, `At most ${MAX_ROWS} rows per import`);
  return raw.map((row) => {
    const record: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) record[key(k)] = String(v ?? "").trim().replace(/[ ​‌‍﻿]/g, "");
    return record;
  });
}

function clean<T extends Record<string, any>>(obj: T) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;
}

function issues(error: any) {
  return error.issues.map((i: any) => `${i.path.join(".") || "row"}: ${i.message}`);
}

async function finish(user: AuthUser, kind: string, body: { dryRun: boolean; projectId?: string }, results: { status: string }[]) {
  const result = summary(body.dryRun, results);
  if (!body.dryRun) await recordAudit({ user, action: "data.imported", entityType: "Import", projectId: body.projectId, metadata: { kind, rows: result.total, created: result.created, updated: result.updated, failed: result.invalid } });
  return result;
}

function summary(dryRun: boolean, results: { status: string }[]) {
  return {
    dryRun,
    total: results.length,
    valid: results.filter((r) => ["valid", "created", "update", "updated", "unchanged"].includes(r.status)).length,
    invalid: results.filter((r) => r.status === "invalid" || r.status === "failed").length,
    created: results.filter((r) => r.status === "created").length,
    updated: results.filter((r) => r.status === "updated").length,
    results,
  };
}

const day = (value: any) => (value ? new Date(value).toISOString().slice(0, 10) : "");
const same = (a: any, b: any) => String(a ?? "") === String(b ?? "");
const isId = (value: string) => /^[a-f0-9]{24}$/i.test(value);

async function workbook(kind: Kind, rows: any[][]) {
  const columns = COLUMNS[kind];
  const book = new ExcelJS.Workbook();
  const data = book.addWorksheet(SHEET[kind]);
  data.columns = columns.map((c) => ({ header: c.header, width: c.header === "ID" ? 28 : Math.max(16, c.header.length + 4) }));
  data.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  data.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF151617" } };
  data.views = [{ state: "frozen", ySplit: 1 }];
  for (const row of rows) data.addRow(row);
  const help = book.addWorksheet("Instructions");
  help.columns = [
    { header: "Column", width: 24 },
    { header: "Required", width: 12 },
    { header: "Notes", width: 70 },
    { header: "Example", width: 30 },
  ];
  help.getRow(1).font = { bold: true };
  for (const c of columns) help.addRow([c.header, c.required, c.note, c.example]);
  help.addRow([]);
  help.addRow(["Fill rows in the first sheet. Keep the header row. Click Validate before Import."]);
  if (columns.includes(ID_COLUMN)) help.addRow(["Rows with an ID update that record. Empty cells on those rows are left unchanged."]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function template(kind: Kind) {
  return workbook(kind, []);
}

export async function exportSheet(user: AuthUser, kind: Kind, projectId?: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  await recordAudit({ user, action: "data.exported", entityType: "Export", projectId, metadata: { kind: `${kind}_sheet`, format: "xlsx" } });
  if (kind === "tasks") {
    if (!projectId) throw new HttpError(400, "projectId is required");
    const project = await loadVisibleProject(user, projectId);
    const access = await workItemFilter(user, project);
    if (access === null) throw new HttpError(404, "Project not found");
    const items = await WorkItem.find({ projectId: project._id, archivedAt: null, ...access }).sort({ depth: 1, createdAt: 1 }).lean();
    const users = new Map((await User.find({ _id: { $in: items.map((i) => i.assigneeId).filter(Boolean) } }).select("email").lean()).map((u) => [u._id.toString(), u.email]));
    const keys = new Map(items.map((i) => [i._id.toString(), i.key]));
    return workbook(
      kind,
      items.map((i) => [
        i.title, i.type, i.status, i.priority, i.assigneeId ? users.get(i.assigneeId.toString()) : "", day(i.startDate), day(i.dueDate), i.estimateHours, i.storyPoints, i.visibility, (i.labels ?? []).join(", "),
        i.parentId ? keys.get(i.parentId.toString()) ?? "" : "", i.description, i.key, i._id.toString(),
      ])
    );
  }
  if (kind === "clients") {
    const clients = await listClients(user, {});
    return workbook(
      kind,
      clients.map((c: any) => {
        const contact = c.contacts?.find((x: any) => x.isPrimary) ?? c.contacts?.[0];
        const contract = c.contracts?.[0];
        return [c.name, c.companyName, c.email, c.billingAddress, c.taxId, contact?.name, contact?.email, contact?.phone, contact?.title, contract?.contractId, contract?.title, contract?.billingModel, contract?.value, contract?.currency, day(contract?.startDate), day(contract?.endDate), c._id.toString()];
      })
    );
  }
  if (kind === "projects") {
    const [projects, workspaces, clients] = await Promise.all([
      visibleProjects(user, { status: { $ne: "archived" } }),
      Workspace.find({ orgId: user.orgId }).select("name").lean(),
      Client.find({ orgId: user.orgId }).select("name").lean(),
    ]);
    projects.sort((a: any, b: any) => (a.code > b.code ? 1 : -1));
    const userIds = projects.flatMap((p: any) => [p.ownerId, p.projectManagerId]).filter(Boolean);
    const users = await User.find({ _id: { $in: userIds } }).select("email").lean();
    const name = (list: any[], id: any) => list.find((x) => x._id.toString() === id?.toString())?.name;
    const email = (id: any) => users.find((u) => u._id.toString() === id?.toString())?.email;
    const rows = [];
    for (const raw of projects) {
      const p: any = await sanitizeProject(user, raw);
      if (!p.status) continue;
      const s = p.type === "service" ? p.serviceDetails ?? {} : {};
      const d = p.type === "product" ? p.productDetails ?? {} : {};
      rows.push([
        p.name, p.type, name(workspaces, p.workspaceId), p.code, p.description, p.priority, p.status, day(p.startDate), day(p.dueDate),
        email(p.ownerId), email(p.projectManagerId), name(clients, p.clientId), s.sowId, s.billingModel, s.contractValue, s.currency, s.budgetHours, s.budgetAmount,
        d.productLine, d.releaseVersion, d.targetQuarter, d.releaseCadence, p._id.toString(),
      ]);
    }
    return workbook(kind, rows);
  }
  throw new HttpError(400, "Export is available for clients and projects");
}

export async function importClients(user: AuthUser, body: Body) {
  await authorize(user, "client.manage");
  const grants = await matchingGrants(user, "client.manage");
  if (grants.every((g) => g.conditions.includes("billing_fields_only"))) throw new HttpError(403, "Finance can only edit billing fields of existing clients");
  const rows = await readRows(body);

  const existing = await Client.find({ orgId: user.orgId }).lean();
  const names = new Map(existing.map((c) => [c.name.toLowerCase(), c._id.toString()]));
  const emails = new Set<string>();
  const clientRole = await Role.exists({ baseRoleCode: "CL", isExternal: true, status: "active", $or: [{ orgId: null }, { orgId: user.orgId }] });
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const current = row.id ? existing.find((c) => c._id.toString() === row.id) : undefined;
    if (row.id && !current) errors.push(`Unknown client ID ${row.id}`);
    if (!row.contactname && (row.contactemail || row.contactphone || row.contacttitle) && !current) errors.push("Contact Name is required when other contact columns are filled");

    const name = row.name?.toLowerCase();
    const owner = name ? names.get(name) : undefined;
    if (owner && owner !== (current?._id.toString() ?? "new")) errors.push(`A client named "${row.name}" already exists`);
    if (name) names.set(name, current?._id.toString() ?? `row${index}`);

    let data: any;
    let status = "valid";
    if (current) {
      const changes: Record<string, any> = {};
      for (const [field, col] of [["name", "name"], ["companyName", "companyname"], ["email", "email"], ["billingAddress", "billingaddress"], ["taxId", "taxid"]] as const) {
        const value = field === "email" ? row[col]?.toLowerCase() : row[col];
        if (value && !same(value, (current as any)[field])) changes[field] = value;
      }
      const contacts = (current.contacts ?? []).map((c: any) => ({ name: c.name, email: c.email || undefined, phone: c.phone || undefined, title: c.title || undefined, isPrimary: !!c.isPrimary }));
      const primary = contacts.find((c) => c.isPrimary) ?? contacts[0];
      const patch = clean({ name: row.contactname, email: row.contactemail?.toLowerCase(), phone: row.contactphone, title: row.contacttitle });
      if (Object.keys(patch).length) {
        if (primary) {
          if (Object.entries(patch).some(([k, v]) => !same(v, (primary as any)[k]))) {
            Object.assign(primary, patch);
            changes.contacts = contacts;
          }
        } else if (patch.name) {
          changes.contacts = [...contacts, { ...patch, isPrimary: true }];
        } else {
          errors.push("Contact Name is required to add a contact");
        }
      }
      const parsed = updateClientSchema.safeParse(changes);
      if (!parsed.success) errors.push(...issues(parsed.error));
      data = parsed.data;
      status = Object.keys(changes).length ? "update" : "unchanged";
    } else if (!row.id) {
      const contact = row.contactname ? clean({ name: row.contactname, email: row.contactemail?.toLowerCase(), phone: row.contactphone, title: row.contacttitle, isPrimary: true }) : undefined;
      const parsed = createClientSchema.safeParse(clean({ name: row.name, companyName: row.companyname, email: row.email?.toLowerCase(), billingAddress: row.billingaddress, taxId: row.taxid, contacts: contact ? [contact] : undefined }));
      if (!parsed.success) errors.push(...issues(parsed.error));
      data = parsed.data;
      const email = (row.email || (row.contactname ? row.contactemail : "") || "").toLowerCase();
      if (email) {
        if (emails.has(email)) errors.push(`Email ${email} is used on another row`);
        else if (await User.exists({ email })) errors.push(`A user with email ${email} already exists`);
        if (!clientRole) errors.push("Client role is not configured");
        emails.add(email);
      }
    }

    const contract = row.contractid ? clean({
      contractId: row.contractid,
      title: row.contracttitle || row.contractid,
      billingModel: row.billingmodel?.toLowerCase().replace(/[\s&-]+/g, "_").replace("time_material", "time_and_material") || undefined,
      value: row.contractvalue ? Number(row.contractvalue) : undefined,
      currency: row.currency?.toUpperCase() || undefined,
      startDate: normalizeDate(row.startdate) || undefined,
      endDate: normalizeDate(row.enddate) || undefined,
      status: "active",
    }) : undefined;
    if (contract && !contract.title) errors.push("Contract Title is required when Contract ID is filled");
    for (const [label, val] of [["Start Date", row.startdate], ["End Date", row.enddate]] as const) {
      if (val && !normalizeDate(val)) errors.push(`${label} is not a valid date (use YYYY-MM-DD or DD/MM/YYYY)`);
    }

    if (errors.length > 0 || body.dryRun || status === "unchanged") {
      results.push({ row: index + 2, status: errors.length ? "invalid" : status, name: row.name, errors });
      continue;
    }
    try {
      let clientId: string;
      if (current) {
        await updateClient(user, current._id.toString(), data);
        clientId = current._id.toString();
      } else {
        const created = await createClient(user, data, body.sendInvites);
        clientId = (created as any)._id.toString();
      }
      if (contract) {
        const { Client } = await import("../clients/client.model.js");
        const existing = await Client.findOne({ _id: clientId, "contracts.contractId": contract.contractId }).lean();
        if (!existing) await Client.updateOne({ _id: clientId }, { $push: { contracts: contract } });
      }
      results.push({ row: index + 2, status: current ? "updated" : "created", name: row.name, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", name: row.name, errors: [err.message] });
    }
  }
  return finish(user, "clients", body, results);
}

export async function importProjects(user: AuthUser, body: Body) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const rows = await readRows(body);

  const [workspaces, clients, users, existing] = await Promise.all([
    Workspace.find({ orgId: user.orgId, status: "active" }).select("name").lean(),
    Client.find({ orgId: user.orgId, status: "active" }).select("name").lean(),
    User.find({ orgId: user.orgId, status: "active", isExternal: false }).select("email").lean(),
    Project.find({ orgId: user.orgId }).select("code").lean(),
  ]);
  const codes = new Set(existing.map((p) => p.code));
  const byName = <T extends { name: string }>(list: T[], value: string) => list.find((x) => x.name.toLowerCase() === value.toLowerCase());
  const userId = (email: string) => users.find((u) => u.email === email.toLowerCase())?._id.toString();
  const number = (value?: string) => (value ? (isNaN(Number(value)) ? value : Number(value)) : undefined);
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const type = row.type?.toLowerCase();
    const ownerId = row.owneremail ? userId(row.owneremail) : undefined;
    if (row.owneremail && !ownerId) errors.push(`Unknown internal user ${row.owneremail}`);
    const projectManagerId = row.projectmanageremail ? userId(row.projectmanageremail) : undefined;
    if (row.projectmanageremail && !projectManagerId) errors.push(`Unknown internal user ${row.projectmanageremail}`);
    const billingModel = row.billingmodel?.toLowerCase().replace(/[\s&-]+/g, "_").replace("time_material", "time_and_material");
    const service = clean({ sowId: row.sowid, billingModel, contractValue: row.contractvalue, currency: row.currency?.toUpperCase(), budgetHours: number(row.budgethours), budgetAmount: row.budgetamount });
    const product = clean({ productLine: row.productline, releaseVersion: row.releaseversion, targetQuarter: row.targetquarter?.toUpperCase(), releaseCadence: row.releasecadence });

    let current: any;
    if (row.id) {
      try {
        current = isId(row.id) ? await loadVisibleProject(user, row.id) : undefined;
      } catch {
        current = undefined;
      }
      if (!current || current.orgId.toString() !== user.orgId) {
        results.push({ row: index + 2, status: "invalid", name: row.name, errors: [`Unknown project ID ${row.id}`] });
        continue;
      }
    }

    if (current) {
      if (type && type !== current.type) errors.push("Type cannot be changed by upload");
      if (row.code && row.code.toUpperCase() !== current.code) errors.push("Code cannot be changed by upload");
      const ws = row.workspace ? byName(workspaces, row.workspace) : undefined;
      if (row.workspace && ws?._id.toString() !== current.workspaceId?.toString()) errors.push("Workspace cannot be changed by upload");
      const cl = row.client ? byName(clients, row.client) : undefined;
      if (row.client && cl?._id.toString() !== current.clientId?.toString()) errors.push("Client cannot be changed by upload");

      const changes: Record<string, any> = {};
      for (const [field, value] of Object.entries(clean({ name: row.name, description: row.description, priority: row.priority?.toLowerCase(), status: row.status?.toLowerCase(), ownerId, projectManagerId }))) {
        if (!same(value, current[field])) changes[field] = value;
      }
      for (const [field, value] of Object.entries(clean({ startDate: normalizeDate(row.startdate), dueDate: normalizeDate(row.duedate) }))) {
        if (isNaN(Date.parse(value as string))) errors.push(`${field}: Invalid date (use YYYY-MM-DD)`);
        else if (day(value) !== day(current[field])) changes[field] = value;
      }
      const details = (values: Record<string, any>, saved: any = {}) => Object.fromEntries(Object.entries(values).filter(([k, v]) => !same(v, saved[k]?.toString())));
      if (current.type === "service") {
        const changed = details(service, current.serviceDetails);
        if (Object.keys(changed).length) changes.serviceDetails = changed;
        if (Object.keys(product).length) errors.push("Product columns only apply to product projects");
      } else {
        const changed = details(product, current.productDetails);
        if (Object.keys(changed).length) changes.productDetails = changed;
        if (Object.keys(service).length) errors.push("Service columns only apply to service projects");
      }
      const parsed = updateProjectSchema.safeParse(changes);
      if (!parsed.success) errors.push(...issues(parsed.error));
      const status = Object.keys(changes).length ? "update" : "unchanged";
      if (!errors.length && status === "update") {
        try {
          await authorize(user, "project.update", { project: current });
        } catch (err: any) {
          errors.push(err.message);
        }
      }
      if (errors.length > 0 || body.dryRun || status === "unchanged") {
        results.push({ row: index + 2, status: errors.length ? "invalid" : status, name: row.name || current.name, key: current.code, errors });
        continue;
      }
      try {
        await updateProject(user, current._id.toString(), parsed.data);
        results.push({ row: index + 2, status: "updated", name: row.name || current.name, key: current.code, errors: [] });
      } catch (err: any) {
        results.push({ row: index + 2, status: "failed", name: row.name || current.name, key: current.code, errors: [err.message] });
      }
      continue;
    }

    if (type !== "product" && type !== "service") errors.push("Type must be product or service");
    const workspace = row.workspace ? byName(workspaces, row.workspace) : workspaces.length === 1 ? workspaces[0] : undefined;
    if (!workspace) errors.push(row.workspace ? `Unknown workspace "${row.workspace}"` : "Workspace is required");
    const client = row.client ? byName(clients, row.client) : undefined;
    if (row.client && !client) errors.push(`Unknown or inactive client "${row.client}"`);

    const data = clean({
      name: row.name,
      type,
      code: row.code?.toUpperCase(),
      description: row.description,
      priority: row.priority?.toLowerCase(),
      status: row.status?.toLowerCase(),
      startDate: normalizeDate(row.startdate),
      dueDate: normalizeDate(row.duedate),
      workspaceId: workspace?._id.toString(),
      clientId: client?._id.toString(),
      ownerId,
      projectManagerId,
      serviceDetails: type === "service" ? service : undefined,
      productDetails: type === "product" ? product : undefined,
    });

    const parsed = createProjectSchema.safeParse(data);
    if (!parsed.success) errors.push(...issues(parsed.error));
    if (data.code) {
      if (codes.has(data.code)) errors.push(`Project code ${data.code} already exists`);
      codes.add(data.code);
    }
    if (parsed.success && workspace && type) {
      try {
        validateTypeDetails(type, parsed.data);
        await validateCustomFields(user.orgId, type, parsed.data.customFields);
        await authorize(user, "project.create", { workspaceId: parsed.data.workspaceId, clientId: parsed.data.clientId });
      } catch (err: any) {
        errors.push(err.message);
      }
    }

    if (errors.length > 0 || body.dryRun) {
      results.push({ row: index + 2, status: errors.length ? "invalid" : "valid", name: row.name, errors });
      continue;
    }
    try {
      const project: any = await createProject(user, parsed.data);
      results.push({ row: index + 2, status: "created", name: row.name, key: project.code, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", name: row.name, errors: [err.message] });
    }
  }
  return finish(user, "projects", body, results);
}

export async function importUsers(user: AuthUser, body: Body) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  await authorize(user, "user.invite");
  const rows = await readRows(body);

  const [roles, workspaces, clients, projects, teams, people] = await Promise.all([
    Role.find({ $or: [{ orgId: null }, { orgId: user.orgId }], status: "active" }).sort({ orgId: -1 }).lean(),
    Workspace.find({ orgId: user.orgId, status: "active" }).select("name").lean(),
    Client.find({ orgId: user.orgId, status: "active" }).select("name").lean(),
    Project.find({ orgId: user.orgId, status: { $ne: "archived" } }).select("code").lean(),
    Team.find({ orgId: user.orgId }).lean(),
    User.find({ orgId: user.orgId }).select("email isExternal status").lean(),
  ]);
  const canManageTeams = await can(user, "org.settings.manage");
  const emails = new Set<string>();
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const email = row.email?.toLowerCase();
    if (!row.name && !email) errors.push("Name and Email are required");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(`Invalid email ${row.email}`);
    if (email && emails.has(email)) errors.push(`Email ${email} is used on another row`);
    if (email) emails.add(email);

    const existing = email ? people.find((p) => p.email === email) : undefined;
    const lead = ["yes", "y", "true", "1"].includes(row.teamlead?.toLowerCase() ?? "");
    if (row.teamlead && !row.team) errors.push("Team Lead needs a Team");
    if (row.team) {
      if (!canManageTeams) errors.push("You are not allowed to manage teams");
      if (existing && (existing.isExternal || existing.status === "deactivated")) errors.push("Only active internal users can join a team");
    }

    let invite: any;
    if (existing) {
      if (!row.team) {
        const other = await User.exists({ email, orgId: { $ne: user.orgId } });
        errors.push(other ? `Email ${email} is used in another organization` : `User ${email} already exists. Add a Team to put them in a team`);
      }
    } else {
      if (!row.name) errors.push("Name is required");
      if (email && (await User.exists({ email }))) errors.push(`Email ${email} is used in another organization`);
      const role = row.role ? roles.find((r) => r.code.toLowerCase() === row.role!.toLowerCase()) : undefined;
      if (!row.role) errors.push("Role is required for new users");
      else if (!role) errors.push(`Unknown role ${row.role}`);
      else if (role.isExternal) errors.push(`Role ${role.code} is for client users. Use the Clients upload instead`);
      const scopeName = (row.scopename ?? "").toLowerCase();
      const scopeType =
        row.scope?.toLowerCase().replace(/\s+/g, "_") ||
        (!role || role.tier === "T1" ? "organization"
          : role.tier === "T2" ? (clients.some((c) => c.name.toLowerCase() === scopeName) && !workspaces.some((w) => w.name.toLowerCase() === scopeName) ? "client" : "workspace")
          : "project");
      let scopeId: string | undefined = user.orgId;
      if (!["organization", "workspace", "client", "project"].includes(scopeType)) errors.push("Scope must be organization, workspace, client or project");
      else if (scopeType !== "organization") {
        const name = row.scopename ?? "";
        const found =
          scopeType === "workspace" ? workspaces.find((w) => w.name.toLowerCase() === name.toLowerCase())
          : scopeType === "client" ? clients.find((c) => c.name.toLowerCase() === name.toLowerCase())
          : projects.find((p) => p.code === name.toUpperCase());
        scopeId = found?._id.toString();
        if (!found) errors.push(name ? `Unknown ${scopeType} "${name}"` : `Scope Name is required for ${scopeType} scope`);
      }
      if (role && !role.isExternal && !TIER_SCOPES[role.tier]?.includes(scopeType)) errors.push(`Role ${role.code} cannot be given at ${scopeType} scope`);
      if (role && scopeId && !errors.length) {
        try {
          const target = await resolveScope(user.orgId, scopeType, scopeId);
          if (target.project && !role.projectTypes.includes(target.project.type)) errors.push(`Role ${role.code} is not available on ${target.project.type} projects`);
          await authorize(user, "user.invite", target);
        } catch (err: any) {
          errors.push(err.message);
        }
      }
      invite = role && { email, name: row.name, roleId: role._id.toString(), scopeType, scopeId: scopeType === "organization" ? undefined : scopeId, designation: row.designation || undefined, department: row.department || undefined };
    }

    const status = existing ? "update" : "valid";
    const label = row.team ? `${row.name || email} → ${row.team}${lead ? " (lead)" : ""}` : row.name || email;
    if (errors.length > 0 || body.dryRun) {
      results.push({ row: index + 2, status: errors.length ? "invalid" : status, name: label, errors });
      continue;
    }
    try {
      const memberId = existing ? existing._id.toString() : (await inviteUser(user, invite, body.sendInvites))._id.toString();
      if (row.team) {
        let team = teams.find((t) => t.name.toLowerCase() === row.team!.toLowerCase());
        if (!team) {
          const created = await Team.create({ orgId: user.orgId, name: row.team, department: row.department || undefined, memberIds: [] });
          await recordAudit({ user, action: "team.created", entityType: "Team", entityId: created._id, after: created.toObject() });
          team = created.toObject() as any;
          teams.push(team!);
        }
        await Team.updateOne({ _id: team!._id }, { $addToSet: { memberIds: memberId }, ...(lead ? { leadId: memberId } : {}) });
        await recordAudit({ user, action: "team.updated", entityType: "Team", entityId: team!._id, after: { added: memberId, lead } });
      }
      results.push({ row: index + 2, status: existing ? "updated" : "created", name: label, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", name: label, errors: [err.message] });
    }
  }
  return finish(user, "users", body, results);
}


export async function importTasks(user: AuthUser, body: Body & { projectId?: string }) {
  if (!body.projectId) throw new HttpError(400, "projectId is required");
  const project = await loadVisibleProject(user, body.projectId);
  await authorize(user, "task.bulk", { project });
  const rows = await readRows(body);
  const access = await workItemFilter(user, project);
  if (access === null) throw new HttpError(404, "Project not found");
  const existing = await WorkItem.find({ projectId: project._id, archivedAt: null, ...access }).lean();
  const byId = new Map(existing.map((i) => [i._id.toString(), i]));
  const byKey = new Map(existing.map((i) => [i.key.toUpperCase(), i]));
  const people = await User.find({ orgId: user.orgId, status: "active" }).select("email").lean();
  const userId = (email: string) => people.find((p) => p.email === email.toLowerCase())?._id.toString();
  const PRIORITIES = ["critical", "high", "medium", "low"];
  const num = (v?: string) => (v ? Number(v) : undefined);
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const current = row.id ? byId.get(row.id) : undefined;
    if (row.id && !current) errors.push(`Unknown task ID ${row.id} in this project`);
    const rawType = row.type?.toLowerCase().replace(/[\s-]+/g, "_");
    const type = rawType === "story" ? "user_story" : rawType === "sub_task" ? "subtask" : rawType;
    const priority = row.priority?.toLowerCase();
    const status = row.status?.toLowerCase().replace(/\s+/g, "_");
    const visibility = row.visibility?.toLowerCase();
    if (priority && !PRIORITIES.includes(priority)) errors.push(`Priority must be ${PRIORITIES.join(", ")}`);
    if (visibility && !["internal", "shared"].includes(visibility)) errors.push("Visibility must be internal or shared");
    for (const [label, raw] of [["Start Date", row.startdate], ["Due Date", row.duedate]] as const) {
      const value = normalizeDate(raw);
      if (raw) { row[label === "Start Date" ? "startdate" : "duedate"] = value ?? raw; }
      if (value && isNaN(Date.parse(value))) errors.push(`${label} is not a valid date (use YYYY-MM-DD)`);
    }
    for (const [label, value] of [["Estimate Hours", row.estimatehours], ["Story Points", row.storypoints]] as const) if (value && (isNaN(Number(value)) || Number(value) < 0)) errors.push(`${label} must be a positive number`);
    const unassign = row.assigneeemail === "-";
    const assigneeId = row.assigneeemail && !unassign ? userId(row.assigneeemail) : undefined;
    if (row.assigneeemail && !unassign && !assigneeId) errors.push(`Unknown user ${row.assigneeemail}`);
    const labels = row.labels ? row.labels.split(",").map((l) => l.trim()).filter(Boolean) : undefined;

    if (current) {
      if (type && type !== current.type) errors.push("Type cannot be changed by upload");
      if (row.parentkey && row.parentkey.toUpperCase() !== (current.parentId ? existing.find((e) => e._id.toString() === current.parentId!.toString())?.key.toUpperCase() : undefined)) errors.push("Parent cannot be changed by upload");
      const changes: Record<string, any> = {};
      const set = (field: string, value: any, saved: any) => {
        if (value !== undefined && value !== "" && String(value) !== String(saved ?? "")) changes[field] = value;
      };
      set("title", row.title, current.title);
      set("description", row.description, current.description);
      set("priority", priority, current.priority);
      set("visibility", visibility, current.visibility);
      set("estimateHours", num(row.estimatehours), current.estimateHours);
      set("storyPoints", num(row.storypoints), current.storyPoints);
      if (row.startdate && day(row.startdate) !== day(current.startDate)) changes.startDate = row.startdate;
      if (row.duedate && day(row.duedate) !== day(current.dueDate)) changes.dueDate = row.duedate;
      if (unassign && current.assigneeId) changes.assigneeId = null;
      else if (assigneeId && assigneeId !== current.assigneeId?.toString()) changes.assigneeId = assigneeId;
      if (labels && labels.join(",") !== (current.labels ?? []).join(",")) changes.labels = labels;
      if (status && status !== current.status) {
        if (!TRANSITIONS[current.status]?.includes(status)) errors.push(`Cannot move from ${current.status} to ${status}`);
        else changes.status = status;
      }
      const state = Object.keys(changes).length ? "update" : "unchanged";
      if (errors.length || body.dryRun || state === "unchanged") {
        results.push({ row: index + 2, status: errors.length ? "invalid" : state, name: row.title || current.title, key: current.key, errors });
        continue;
      }
      try {
        await updateWorkItem(user, current._id.toString(), changes);
        results.push({ row: index + 2, status: "updated", name: row.title || current.title, key: current.key, errors: [] });
      } catch (err: any) {
        results.push({ row: index + 2, status: "failed", name: row.title || current.title, key: current.key, errors: [err.message] });
      }
      continue;
    }

    if (row.id) {
      results.push({ row: index + 2, status: "invalid", name: row.title, errors });
      continue;
    }
    const itemType = type || "task";
    if (!row.title) errors.push("Title is required");
    else if (row.title.length > 200) errors.push("Title must be at most 200 characters");
    if (!ALLOWED_PARENTS[project.type]?.[itemType]) errors.push(`Type ${itemType} is not valid for ${project.type} projects`);
    if (status && !["backlog", "todo"].includes(status)) errors.push("New tasks start in backlog or todo");
    if (project.type === "service" && !row.duedate) errors.push("Due Date is required on service projects");
    const parent = row.parentkey ? byKey.get(row.parentkey.toUpperCase()) : undefined;
    if (row.parentkey && !parent) errors.push(`Unknown parent ${row.parentkey}`);
    if (errors.length || body.dryRun) {
      results.push({ row: index + 2, status: errors.length ? "invalid" : "valid", name: row.title, errors });
      continue;
    }
    try {
      const item = await createWorkItem(
        user,
        project._id.toString(),
        clean({ title: row.title, type: itemType, description: row.description, priority, status, assigneeId, parentId: parent?._id.toString(), startDate: row.startdate ? new Date(row.startdate) : undefined, dueDate: row.duedate ? new Date(row.duedate) : undefined, estimateHours: num(row.estimatehours), storyPoints: num(row.storypoints), visibility, labels }),
        true
      );
      byKey.set(item.key.toUpperCase(), item.toObject() as any);
      results.push({ row: index + 2, status: "created", name: row.title, key: item.key, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", name: row.title, errors: [err.message] });
    }
  }
  return finish(user, "tasks", body, results);
}
