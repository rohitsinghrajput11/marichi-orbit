import mongoose from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import { Expense } from "../modules/expenses/expense.model.js";
import { Invoice } from "../modules/invoices/invoice.model.js";
import { Milestone } from "../modules/milestones/milestone.model.js";
import { Project } from "../modules/projects/project.model.js";
import { parseText } from "../modules/quick-add/quick-add.service.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, asha: any, fn1: any, fn2: any, sa: any, auth: Record<string, string>;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  const client = await createClient(org);
  pm = await createUser(org, { name: "Priya Menon" });
  asha = await createUser(org, { name: "Asha Rao", email: "asha.rao@team.test" });
  fn1 = await createUser(org);
  fn2 = await createUser(org);
  sa = await createUser(org);
  project = await createProject(org, ws, { type: "service", clientId: client._id, status: "active" });
  await Project.updateOne({ _id: project._id }, { "serviceDetails.currency": "INR" });
  await bind(pm, "PM", "project", project._id);
  await bind(asha, "TM", "project", project._id);
  await bind(fn1, "FN", "organization", org._id);
  await bind(fn2, "FN", "organization", org._id);
  await bind(sa, "SA", "organization", org._id);
  auth = { pm: await tokenFor(pm), asha: await tokenFor(asha), fn1: await tokenFor(fn1), fn2: await tokenFor(fn2), sa: await tokenFor(sa) };
});

describe("quick add parser", () => {
  const today = "2030-01-02";
  it("reads project, person, dates, priority, type and estimate", () => {
    expect(parseText("Fix login @asha tomorrow #SVC-003", today)).toMatchObject({ title: "Fix login", mention: "asha", projectCode: "SVC-003", dueDate: "2030-01-03" });
    expect(parseText("Release notes by fri !high ~3h", today)).toMatchObject({ title: "Release notes", dueDate: "2030-01-04", priority: "high", estimateHours: 3 });
    expect(parseText("Crash on save /bug !!! 5 Feb", today)).toMatchObject({ title: "Crash on save", type: "bug", priority: "critical", dueDate: "2030-02-05" });
    expect(parseText("Plan in 2 weeks", today).dueDate).toBe("2030-01-16");
    expect(parseText("Audit 15/03", today).dueDate).toBe("2030-03-15");
    expect(parseText("Audit 2030-06-01", today).dueDate).toBe("2030-06-01");
    expect(parseText("Kickoff next week", today).dueDate).toBe("2030-01-07");
    expect(parseText("Call the team monday", today).dueDate).toBe("2030-01-07");
    expect(parseText("Just a title", today)).toEqual({ title: "Just a title" });
  });
});

describe("quick add API", () => {
  it("previews and creates a task from one line", async () => {
    const text = `Fix login @asha tomorrow #${project.code} !high`;
    const preview = await api().post("/api/v1/quick-add/preview").set("Authorization", auth.pm!).send({ text });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ title: "Fix login", project: { code: project.code }, assignee: { name: "Asha Rao" }, priority: "high", ready: true });

    const missing = await api().post("/api/v1/quick-add/preview").set("Authorization", auth.pm!).send({ text: `Write docs #${project.code}` });
    expect(missing.body.ready).toBe(false);
    expect(missing.body.warnings.join(" ")).toMatch(/due date/);
    expect((await api().post("/api/v1/quick-add/preview").set("Authorization", auth.pm!).send({ text: "Thing @nobody tomorrow" })).body.warnings.length).toBeGreaterThan(0);

    const created = await api().post("/api/v1/quick-add").set("Authorization", auth.pm!).send({ text });
    expect(created.status).toBe(201);
    const item = await WorkItem.findById(created.body._id).lean();
    expect(item?.assigneeId?.toString()).toBe(asha._id.toString());
    expect(item?.priority).toBe("high");
    expect(item?.dueDate).toBeTruthy();

    const scoped = await api().post("/api/v1/quick-add").set("Authorization", auth.pm!).send({ text: "Prep agenda @me today", projectId: project._id.toString() });
    expect(scoped.status).toBe(201);
    expect((await api().post("/api/v1/quick-add").set("Authorization", auth.pm!).send({ text: `x #${project.code}` })).status).toBe(422);
  });
});

describe("approval rules", () => {
  it("requires two approvals for large expenses, from the named roles only", async () => {
    expect((await api().post("/api/v1/approval-rules").set("Authorization", auth.pm!).send({ name: "x", entity: "expense", minAmount: 1, approvalsRequired: 2 })).status).toBe(403);
    const rule = await api().post("/api/v1/approval-rules").set("Authorization", auth.sa!).send({ name: "Big spend", entity: "expense", minAmount: 10000, approvalsRequired: 2, approverRoles: ["FN"] });
    expect(rule.status).toBe(201);

    const small = await api().post(`/api/v1/projects/${project._id}/expenses`).set("Authorization", auth.fn1!).send({ date: "2030-01-05", description: "Taxi", amount: "500" });
    expect(small.body.status).toBe("approved");

    const big = await api().post(`/api/v1/projects/${project._id}/expenses`).set("Authorization", auth.asha!).send({ date: "2030-01-05", description: "Laptop", amount: "12000" });
    expect(big.body.status).toBe("pending");
    expect(big.body.approval).toMatchObject({ required: 2, count: 0 });

    expect((await api().post(`/api/v1/expenses/${big.body._id}/decision`).set("Authorization", auth.pm!).send({ decision: "approved" })).status).toBe(403);
    const first = await api().post(`/api/v1/expenses/${big.body._id}/decision`).set("Authorization", auth.fn1!).send({ decision: "approved" });
    expect(first.body.status).toBe("pending");
    expect(first.body.approval).toMatchObject({ count: 1, remaining: 1 });
    expect((await api().post(`/api/v1/expenses/${big.body._id}/decision`).set("Authorization", auth.fn1!).send({ decision: "approved" })).status).toBe(409);
    const second = await api().post(`/api/v1/expenses/${big.body._id}/decision`).set("Authorization", auth.fn2!).send({ decision: "approved" });
    expect(second.body.status).toBe("approved");

    const managerBig = await api().post(`/api/v1/projects/${project._id}/expenses`).set("Authorization", auth.fn1!).send({ date: "2030-01-06", description: "Server", amount: "20000" });
    expect(managerBig.body.status).toBe("pending");
    expect((await Expense.countDocuments({ projectId: project._id, status: "approved" }))).toBe(2);
  });

  it("blocks sending large invoices until approved by someone else", async () => {
    await api().post("/api/v1/approval-rules").set("Authorization", auth.sa!).send({ name: "Large invoice", entity: "invoice", minAmount: 50000, approvalsRequired: 1 });
    const m = await Milestone.create({ name: "Phase 1", orgId: org._id, projectId: project._id, isBillingMilestone: true, billingAmount: mongoose.Types.Decimal128.fromString("60000.00"), status: "completed", billingStatus: "ready_for_invoice" });
    const inv = await api().post("/api/v1/invoices/from-milestones").set("Authorization", auth.fn1!).send({ projectId: project._id, milestoneIds: [m._id], taxPercent: 0 });
    expect(inv.status).toBe(201);
    expect(inv.body.approval).toMatchObject({ required: 1, count: 0 });
    expect((await api().post(`/api/v1/invoices/${inv.body._id}/status`).set("Authorization", auth.fn1!).send({ status: "sent" })).status).toBe(422);
    expect((await api().post(`/api/v1/invoices/${inv.body._id}/email`).set("Authorization", auth.fn1!).send({ to: "ap@x.test" })).status).toBe(422);
    expect((await api().post(`/api/v1/invoices/${inv.body._id}/approve`).set("Authorization", auth.fn1!)).status).toBe(403);
    const ok = await api().post(`/api/v1/invoices/${inv.body._id}/approve`).set("Authorization", auth.fn2!);
    expect(ok.body.approval.complete).toBe(true);
    expect((await api().post(`/api/v1/invoices/${inv.body._id}/status`).set("Authorization", auth.fn1!).send({ status: "sent" })).status).toBe(200);
    expect((await Invoice.findById(inv.body._id).lean())?.status).toBe("sent");
    const rules = await api().get("/api/v1/approval-rules").set("Authorization", auth.pm!);
    expect(rules.body).toHaveLength(2);
  });
});
