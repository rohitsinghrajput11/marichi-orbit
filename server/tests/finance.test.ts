import mongoose from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { checkBudgetAlerts } from "../modules/finance/finance.service.js";
import { Notification } from "../modules/notifications/notification.model.js";
import { Project } from "../modules/projects/project.model.js";
import { TimeLog } from "../modules/time-logs/time-log.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, client: any, project: any, task: any, dev: any, pm: any, fn1: any, fn2: any, am: any;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  client = await createClient(org);
  dev = await createUser(org, { designation: "Senior Developer" });
  pm = await createUser(org);
  fn1 = await createUser(org);
  fn2 = await createUser(org);
  am = await createUser(org);
  project = await createProject(org, ws, { type: "service", clientId: client._id, projectManagerId: pm._id });
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(fn1, "FN", "organization", org._id);
  await bind(fn2, "FN", "organization", org._id);
  await bind(am, "AM", "client", client._id);
  task = await WorkItem.create({ key: `${project.code}-1`, title: "Work", type: "task", orgId: org._id, projectId: project._id, dueDate: new Date(), billable: true });
});

describe("rate cards", () => {
  let rateCardId: string;

  it("requires a second Finance Manager to approve (four-eyes)", async () => {
    const created = await api()
      .post("/api/v1/rate-cards")
      .set("Authorization", await tokenFor(fn1))
      .send({ name: "Standard", currency: "INR", entries: [{ designation: "Senior Developer", billRate: "3000.00", costRate: "1200.00", effectiveFrom: "2026-01-01" }] });
    expect(created.status).toBe(201);
    rateCardId = created.body._id;
    expect((await api().post(`/api/v1/rate-cards/${rateCardId}/approve`).set("Authorization", await tokenFor(fn1))).status).toBe(403);
    expect((await api().post(`/api/v1/rate-cards/${rateCardId}/approve`).set("Authorization", await tokenFor(fn2))).status).toBe(200);
    expect((await api().post("/api/v1/rate-cards").set("Authorization", await tokenFor(pm)).send({ name: "x", entries: [{ designation: "x", billRate: "1", costRate: "1", effectiveFrom: "2026-01-01" }] })).status).toBe(403);
  });

  it("shows Account Managers bill rates but not cost rates", async () => {
    await Project.updateOne({ _id: project._id }, { "serviceDetails.rateCardId": rateCardId });
    const res = await api().get(`/api/v1/rate-cards?projectId=${project._id}`).set("Authorization", await tokenFor(am));
    expect(res.status).toBe(200);
    expect(res.body[0].entries[0].billRate).toBe("3000.00");
    expect(res.body[0].entries[0].costRate).toBeUndefined();
    expect((await api().get("/api/v1/rate-cards").set("Authorization", await tokenFor(pm))).status).toBe(403);
  });
});

describe("budget monitoring", () => {
  it("computes budget vs actual from approved time × rate card with decimal-safe money", async () => {
    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 10.25, date: new Date(), billable: true, status: "approved" });
    const res = await api().get(`/api/v1/projects/${project._id}/budget`).set("Authorization", await tokenFor(fn1));
    expect(res.status).toBe(200);
    expect(res.body.hours.approved).toBe(10.25);
    expect(res.body.money.billedAmount).toBe("30750.00");
    expect(res.body.margin.cost).toBe("12300.00");
    expect(res.body.margin.margin).toBe("18450.00");
  });

  it("fires 50% and 80% alerts once each from approved time only, to the PM and Account Manager", async () => {
    for (let i = 0; i < 3; i++) {
      await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 15, date: new Date(), billable: true, status: "approved" });
    }
    expect(await checkBudgetAlerts(project._id)).toEqual([50]);
    expect(await checkBudgetAlerts(project._id)).toEqual([]);
    for (let i = 0; i < 2; i++) {
      await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 15, date: new Date(), billable: true, status: "submitted" });
    }
    expect(await checkBudgetAlerts(project._id)).toEqual([]);
    const budget = await api().get(`/api/v1/projects/${project._id}/budget`).set("Authorization", await tokenFor(fn1));
    expect(budget.body.hours.approved).toBe(55.25);
    expect(budget.body.hours.pending).toBe(30);
    expect(budget.body.money.actualValue).toBe(budget.body.money.billedAmount);
    await TimeLog.updateMany({ projectId: project._id, status: "submitted" }, { status: "approved" });
    expect(await checkBudgetAlerts(project._id)).toEqual([80]);
    expect(await Notification.countDocuments({ userId: pm._id, type: "budget_threshold" })).toBe(2);
    expect(await Notification.countDocuments({ userId: am._id, type: "budget_threshold" })).toBe(2);
    expect(await AuditEvent.countDocuments({ action: "budget.threshold_reached", projectId: project._id })).toBe(2);
  });

  it("exports invoice-ready billable hours with an audit record", async () => {
    const from = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const res = await api().get(`/api/v1/finance/invoice-export?clientId=${client._id}&from=${from}&to=${to}`).set("Authorization", await tokenFor(fn1));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    const lines = res.text.trim().split("\n");
    expect(lines[0]).toContain("amount");
    expect(lines).toHaveLength(7);
    expect(await AuditEvent.countDocuments({ action: "invoice.exported" })).toBe(1);
    expect((await api().get(`/api/v1/finance/invoice-export?clientId=${client._id}&from=${from}&to=${to}`).set("Authorization", await tokenFor(pm))).status).toBe(403);
  });

  it("restricts utilization to financial report viewers", async () => {
    expect((await api().get("/api/v1/finance/utilization").set("Authorization", await tokenFor(fn1))).status).toBe(200);
    expect((await api().get("/api/v1/finance/utilization").set("Authorization", await tokenFor(dev))).status).toBe(403);
  });

  it("keeps money values exact through Decimal128", async () => {
    const value = await Project.findById(project._id).lean();
    expect(value!.serviceDetails!.contractValue).toBeInstanceOf(mongoose.Types.Decimal128);
  });
});

describe("audit log", () => {
  it("is append-only and readable only by audit roles", async () => {
    const event = await AuditEvent.findOne();
    await expect(AuditEvent.updateOne({ _id: event!._id }, { action: "tampered" })).rejects.toThrow(/append-only/);
    await expect(AuditEvent.deleteOne({ _id: event!._id })).rejects.toThrow(/append-only/);

    expect((await api().get("/api/v1/audit-events").set("Authorization", await tokenFor(pm))).status).toBe(403);
    const sec = await createUser(org);
    await bind(sec, "SEC", "organization", org._id);
    const list = await api().get("/api/v1/audit-events?limit=5").set("Authorization", await tokenFor(sec));
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(list.body)).not.toMatch(/password|mfaSecret/);
  });
});
