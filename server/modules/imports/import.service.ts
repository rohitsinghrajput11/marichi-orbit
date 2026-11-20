import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Client } from "../clients/client.model.js";
import { createClient } from "../clients/client.service.js";
import { createClientSchema } from "../clients/client.validation.js";
import { Project } from "../projects/project.model.js";
import { createProject, validateCustomFields, validateTypeDetails } from "../projects/project.service.js";
import { createProjectSchema } from "../projects/project.validation.js";
import { authorize, matchingGrants } from "../roles/authorization.service.js";
import { Role } from "../roles/role.model.js";
import { User } from "../users/user.model.js";
import { xlsxRows } from "../work-items/work-item.service.js";
import { Workspace } from "../workspaces/workspace.model.js";

const MAX_ROWS = 500;

type Column = { header: string; required: string; note: string; example: string };

const CLIENT_COLUMNS: Column[] = [
  { header: "Name", required: "Yes", note: "Client name, must be unique", example: "Acme Corp" },
  { header: "Company Name", required: "No", note: "Legal company name", example: "Acme Technologies Pvt Ltd" },
  { header: "Email", required: "No", note: "Portal login email. The client gets an OTP portal invite", example: "billing@acme.com" },
  { header: "Billing Address", required: "No", note: "", example: "12 MG Road, Bengaluru" },
  { header: "Tax ID", required: "No", note: "GST / VAT number", example: "29ABCDE1234F1Z5" },
  { header: "Contact Name", required: "No", note: "Primary contact person", example: "Priya Sharma" },
  { header: "Contact Email", required: "No", note: "Used as login email when Email is empty", example: "priya@acme.com" },
  { header: "Contact Phone", required: "No", note: "", example: "+91 98765 43210" },
  { header: "Contact Title", required: "No", note: "", example: "Head of Marketing" },
];

const PROJECT_COLUMNS: Column[] = [
  { header: "Name", required: "Yes", note: "Project name", example: "Acme Website Redesign" },
  { header: "Type", required: "Yes", note: "product or service", example: "service" },
  { header: "Workspace", required: "Yes*", note: "Workspace name. Optional when only one workspace exists", example: "Delivery" },
  { header: "Code", required: "No", note: "Like SVC-010. Generated when empty", example: "" },
  { header: "Description", required: "No", note: "", example: "Full redesign of the marketing site" },
  { header: "Priority", required: "No", note: "critical, high, medium or low", example: "high" },
  { header: "Status", required: "No", note: "draft or planned", example: "planned" },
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
];

const key = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

async function readRows(body: { csv?: string; xlsx?: string }) {
  const raw = body.xlsx ? await xlsxRows(body.xlsx) : (parse(body.csv ?? "", { columns: true, skip_empty_lines: true, trim: true, bom: true }) as Record<string, string>[]);
  if (raw.length === 0) throw new HttpError(400, "The file has no data rows");
  if (raw.length > MAX_ROWS) throw new HttpError(400, `At most ${MAX_ROWS} rows per import`);
  return raw.map((row) => {
    const record: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) record[key(k)] = String(v ?? "").trim();
    return record;
  });
}

function clean<T extends Record<string, any>>(obj: T) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;
}

function issues(error: any) {
  return error.issues.map((i: any) => `${i.path.join(".") || "row"}: ${i.message}`);
}

function summary(dryRun: boolean, results: { status: string }[]) {
  return {
    dryRun,
    total: results.length,
    valid: results.filter((r) => r.status === "valid" || r.status === "created").length,
    invalid: results.filter((r) => r.status === "invalid" || r.status === "failed").length,
    created: results.filter((r) => r.status === "created").length,
    results,
  };
}

export async function template(kind: "clients" | "projects") {
  const columns = kind === "clients" ? CLIENT_COLUMNS : PROJECT_COLUMNS;
  const workbook = new ExcelJS.Workbook();
  const data = workbook.addWorksheet(kind === "clients" ? "Clients" : "Projects");
  data.columns = columns.map((c) => ({ header: c.header, width: Math.max(16, c.header.length + 4) }));
  data.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  data.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF151617" } };
  data.views = [{ state: "frozen", ySplit: 1 }];
  const help = workbook.addWorksheet("Instructions");
  help.columns = [
    { header: "Column", width: 24 },
    { header: "Required", width: 12 },
    { header: "Notes", width: 60 },
    { header: "Example", width: 30 },
  ];
  help.getRow(1).font = { bold: true };
  for (const c of columns) help.addRow([c.header, c.required, c.note, c.example]);
  help.addRow([]);
  help.addRow(["Fill rows in the first sheet. Keep the header row. Click Validate before Import."]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function importClients(user: AuthUser, body: { csv?: string; xlsx?: string; dryRun: boolean }) {
  await authorize(user, "client.manage");
  const grants = await matchingGrants(user, "client.manage");
  if (grants.every((g) => g.conditions.includes("billing_fields_only"))) throw new HttpError(403, "Finance can only edit billing fields of existing clients");
  const rows = await readRows(body);

  const names = new Set((await Client.find({ orgId: user.orgId }).select("name").lean()).map((c) => c.name.toLowerCase()));
  const emails = new Set<string>();
  const clientRole = await Role.exists({ baseRoleCode: "CL", isExternal: true, status: "active", $or: [{ orgId: null }, { orgId: user.orgId }] });
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const contact = row.contactname ? clean({ name: row.contactname, email: row.contactemail?.toLowerCase(), phone: row.contactphone, title: row.contacttitle, isPrimary: true }) : undefined;
    if (!row.contactname && (row.contactemail || row.contactphone || row.contacttitle)) errors.push("Contact Name is required when other contact columns are filled");
    const parsed = createClientSchema.safeParse(clean({ name: row.name, companyName: row.companyname, email: row.email?.toLowerCase(), billingAddress: row.billingaddress, taxId: row.taxid, contacts: contact ? [contact] : undefined }));
    if (!parsed.success) errors.push(...issues(parsed.error));

    const name = row.name?.toLowerCase();
    if (name && names.has(name)) errors.push(`A client named "${row.name}" already exists`);
    const email = (row.email || (row.contactname ? row.contactemail : "") || "").toLowerCase();
    if (email) {
      if (emails.has(email)) errors.push(`Email ${email} is used on another row`);
      else if (await User.exists({ email })) errors.push(`A user with email ${email} already exists`);
      if (!clientRole) errors.push("Client role is not configured");
      emails.add(email);
    }
    if (name) names.add(name);

    if (errors.length > 0 || body.dryRun) {
      results.push({ row: index + 2, status: errors.length ? "invalid" : "valid", name: row.name, errors });
      continue;
    }
    try {
      await createClient(user, parsed.data);
      results.push({ row: index + 2, status: "created", name: row.name, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", name: row.name, errors: [err.message] });
    }
  }
  return summary(body.dryRun, results);
}

export async function importProjects(user: AuthUser, body: { csv?: string; xlsx?: string; dryRun: boolean }) {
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
  const results = [];

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const type = row.type?.toLowerCase();
    if (type !== "product" && type !== "service") errors.push("Type must be product or service");

    const workspace = row.workspace ? byName(workspaces, row.workspace) : workspaces.length === 1 ? workspaces[0] : undefined;
    if (!workspace) errors.push(row.workspace ? `Unknown workspace "${row.workspace}"` : "Workspace is required");
    const client = row.client ? byName(clients, row.client) : undefined;
    if (row.client && !client) errors.push(`Unknown or inactive client "${row.client}"`);
    const ownerId = row.owneremail ? userId(row.owneremail) : undefined;
    if (row.owneremail && !ownerId) errors.push(`Unknown internal user ${row.owneremail}`);
    const projectManagerId = row.projectmanageremail ? userId(row.projectmanageremail) : undefined;
    if (row.projectmanageremail && !projectManagerId) errors.push(`Unknown internal user ${row.projectmanageremail}`);

    const number = (value?: string) => (value ? (isNaN(Number(value)) ? value : Number(value)) : undefined);
    const data = clean({
      name: row.name,
      type,
      code: row.code?.toUpperCase(),
      description: row.description,
      priority: row.priority?.toLowerCase(),
      status: row.status?.toLowerCase(),
      startDate: row.startdate,
      dueDate: row.duedate,
      workspaceId: workspace?._id.toString(),
      clientId: client?._id.toString(),
      ownerId,
      projectManagerId,
      serviceDetails:
        type === "service"
          ? clean({
              sowId: row.sowid,
              billingModel: row.billingmodel?.toLowerCase().replace(/[\s&-]+/g, "_").replace("time_material", "time_and_material"),
              contractValue: row.contractvalue,
              currency: row.currency?.toUpperCase(),
              budgetHours: number(row.budgethours),
              budgetAmount: row.budgetamount,
            })
          : undefined,
      productDetails: type === "product" ? clean({ productLine: row.productline, releaseVersion: row.releaseversion, targetQuarter: row.targetquarter?.toUpperCase(), releaseCadence: row.releasecadence }) : undefined,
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
  return summary(body.dryRun, results);
}
