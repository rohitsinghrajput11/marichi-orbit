import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { TimeLog } from "../modules/time-logs/time-log.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, dev: any, admin: any, pmAuth: string, adminAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  project = await createProject(org, ws, { type: "product" });
  pm = await createUser(org);
  dev = await createUser(org, { email: "dev.one@team.test", password: await bcrypt.hash("right-password-1", 4) });
  admin = await createUser(org);
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(admin, "SA", "organization", org._id);
  pmAuth = await tokenFor(pm);
  adminAuth = await tokenFor(admin);
});

const binary = (r: any, cb: any) => {
  const chunks: Buffer[] = [];
  r.on("data", (c: Buffer) => chunks.push(c));
  r.on("end", () => cb(null, Buffer.concat(chunks)));
};

async function sheetRows(buffer: Buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as any);
  const rows: any[][] = [];
  book.worksheets[0]!.eachRow((row) => rows.push((row.values as any[]).slice(1).map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ?? ""))));
  return rows;
}

async function toXlsx(rows: any[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Tasks");
  for (const r of rows) sheet.addRow(r);
  return Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
}

describe("task upload and export", () => {
  it("creates tasks from a sheet, exports them and applies edits as updates", async () => {
    const csv = ["Title,Type,Priority,Assignee Email,Due Date,Estimate Hours,Labels", "Login page,story,high,dev.one@team.test,2030-02-01,8,\"ui, auth\"", "Bad one,banana,,,,,", "Ghost,task,,nobody@x.test,,,"].join("\n");
    const dry = await api().post("/api/v1/imports/tasks").set("Authorization", pmAuth).send({ csv, projectId: project._id, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.results.map((r: any) => r.status)).toEqual(["valid", "invalid", "invalid"]);
    const real = await api().post("/api/v1/imports/tasks").set("Authorization", pmAuth).send({ csv: csv.split("\n").slice(0, 2).join("\n"), projectId: project._id, dryRun: false });
    expect(real.body.created).toBe(1);
    const created = await WorkItem.findOne({ projectId: project._id, title: "Login page" }).lean();
    expect(created?.assigneeId?.toString()).toBe(dev._id.toString());
    expect(created?.labels).toEqual(["ui", "auth"]);

    const exported = await api().get(`/api/v1/imports/export/tasks?projectId=${project._id}`).set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(exported.status).toBe(200);
    const rows = await sheetRows(exported.body);
    const head = rows[0]!;
    const col = (h: string) => head.indexOf(h);
    expect(rows).toHaveLength(2);
    const again = await api().post("/api/v1/imports/tasks").set("Authorization", pmAuth).send({ xlsx: await toXlsx(rows), projectId: project._id, dryRun: true });
    expect(again.body.results.map((r: any) => r.status)).toEqual(["unchanged"]);

    rows[1]![col("Title")] = "Login page v2";
    rows[1]![col("Status")] = "in_progress";
    rows[1]![col("Estimate Hours")] = 12;
    const bad = rows.map((r) => [...r]);
    bad[1]![col("Status")] = "accepted";
    expect((await api().post("/api/v1/imports/tasks").set("Authorization", pmAuth).send({ xlsx: await toXlsx(bad), projectId: project._id, dryRun: true })).body.invalid).toBe(1);
    const updated = await api().post("/api/v1/imports/tasks").set("Authorization", pmAuth).send({ xlsx: await toXlsx(rows), projectId: project._id, dryRun: false });
    expect(updated.body.updated).toBe(1);
    const saved = await WorkItem.findById(created!._id).lean();
    expect(saved?.title).toBe("Login page v2");
    expect(saved?.status).toBe("in_progress");
    expect(saved?.estimateHours).toBe(12);
    expect(await AuditEvent.countDocuments({ orgId: org._id, action: "data.imported" })).toBe(2);
    expect((await api().post("/api/v1/imports/tasks").set("Authorization", await tokenFor(dev)).send({ csv, projectId: project._id, dryRun: true })).status).toBe(403);
  });
});

describe("exports and admin activity", () => {
  it("exports time logs across projects with team visibility", async () => {
    const task = await WorkItem.findOne({ projectId: project._id }).lean();
    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task!._id, hours: 3, date: new Date("2030-01-02"), status: "approved" });
    const res = await api().get("/api/v1/reports/time-logs/export?format=xlsx").set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    const rows = await sheetRows(res.body);
    expect(rows.slice(1).some((r) => r.includes("dev.one@team.test"))).toBe(true);
    const own = await api().get("/api/v1/reports/time-logs/export?format=xlsx").set("Authorization", await tokenFor(admin)).buffer(true).parse(binary);
    expect(own.status).toBe(200);
  });

  it("shows login, failed login and export activity to admins only", async () => {
    await api().post("/api/v1/auth/login").send({ email: dev.email, password: "wrong-password" });
    await api().post("/api/v1/auth/login").send({ email: dev.email, password: "wrong-password" });
    const res = await api().get("/api/v1/insights/activity?days=7").set("Authorization", adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.totals.failedLogins).toBeGreaterThanOrEqual(2);
    expect(res.body.failedByUser[0].user.email).toBe("dev.one@team.test");
    expect(res.body.series).toHaveLength(7);
    expect(res.body.exports.some((e: any) => e.action === "data.exported")).toBe(true);
    expect((await api().get("/api/v1/insights/activity").set("Authorization", pmAuth)).status).toBe(403);
  });
});
