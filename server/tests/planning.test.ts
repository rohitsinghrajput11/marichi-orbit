import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; body: string; attachments?: any[] }[] = [];
vi.mock("../modules/notifications/mailer.js", () => ({
  emailDriver: () => "log",
  deliverEmail: async (to: string, subject: string, body = "", attachments?: any[]) => {
    sent.push({ to, subject, body, attachments });
    return "logged";
  },
}));

const { Client } = await import("../modules/clients/client.model.js");
const { Expense } = await import("../modules/expenses/expense.model.js");
const { Milestone } = await import("../modules/milestones/milestone.model.js");
const { Project } = await import("../modules/projects/project.model.js");
const { RateCard } = await import("../modules/rate-cards/rate-card.model.js");
const { TimeLog } = await import("../modules/time-logs/time-log.model.js");
const { WorkItem } = await import("../modules/work-items/work-item.model.js");
const { WorkItemDependency } = await import("../modules/work-items/work-item-dependency.model.js");
const { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } = await import("./helpers.js");

useTestDatabase();

let org: any, ws: any, client: any, project: any, pm: any, dev: any, fn: any, sa: any, pmAuth: string, devAuth: string, fnAuth: string, saAuth: string;
const day = (s: string) => new Date(`${s}T00:00:00Z`);

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  client = await createClient(org);
  pm = await createUser(org);
  dev = await createUser(org, { designation: "Developer", capacityHoursPerWeek: 40 });
  fn = await createUser(org);
  sa = await createUser(org);
  const card = await RateCard.create({ orgId: org._id, name: "Std", status: "active", createdBy: fn._id, entries: [{ designation: "Developer", billRate: "1000.00", costRate: "400.00", effectiveFrom: day("2025-01-01") }] });
  project = await createProject(org, ws, { type: "service", clientId: client._id, status: "active" });
  await Project.updateOne({ _id: project._id }, { projectManagerId: pm._id, "serviceDetails.rateCardId": card._id, "serviceDetails.billingModel": "time_and_material", "serviceDetails.contractValue": "100000", "serviceDetails.currency": "INR" });
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(fn, "FN", "organization", org._id);
  await bind(sa, "SA", "organization", org._id);
  pmAuth = await tokenFor(pm);
  devAuth = await tokenFor(dev);
  fnAuth = await tokenFor(fn);
  saAuth = await tokenFor(sa);
});

beforeEach(() => {
  sent.length = 0;
});

describe("gantt rescheduling", () => {
  it("moves a task and shifts the tasks that depend on it", async () => {
    const base = { orgId: org._id, projectId: project._id, type: "task", status: "todo" };
    const a = await WorkItem.create({ ...base, key: `${project.code}-1`, title: "Design", startDate: day("2030-01-01"), dueDate: day("2030-01-05") });
    const b = await WorkItem.create({ ...base, key: `${project.code}-2`, title: "Build", startDate: day("2030-01-06"), dueDate: day("2030-01-10") });
    const c = await WorkItem.create({ ...base, key: `${project.code}-3`, title: "Test", startDate: day("2030-01-11"), dueDate: day("2030-01-12") });
    await WorkItemDependency.create({ orgId: org._id, workItemId: b._id, dependsOnWorkItemId: a._id, type: "blocks", createdBy: pm._id });
    await WorkItemDependency.create({ orgId: org._id, workItemId: c._id, dependsOnWorkItemId: b._id, type: "blocks", createdBy: pm._id });

    const res = await api().post(`/api/v1/work-items/${a._id}/reschedule`).set("Authorization", pmAuth).send({ startDate: "2030-01-03", dueDate: "2030-01-08", shiftDependents: true });
    expect(res.status).toBe(200);
    expect(res.body.shifted.map((s: any) => s.key)).toEqual([b.key, c.key]);
    expect((await WorkItem.findById(b._id).lean())?.dueDate?.toISOString().slice(0, 10)).toBe("2030-01-13");
    expect((await WorkItem.findById(c._id).lean())?.startDate?.toISOString().slice(0, 10)).toBe("2030-01-14");

    const timeline = await api().get(`/api/v1/reports/projects/${project._id}/timeline`).set("Authorization", pmAuth);
    expect(timeline.body.dependencies).toHaveLength(2);
  });
});

describe("resource booking", () => {
  it("books people onto projects, warns on overbooking and shows in workload", async () => {
    const monday = new Date();
    monday.setUTCHours(0, 0, 0, 0);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const to = new Date(monday.getTime() + 27 * 86400000);
    const first = await api().post("/api/v1/bookings").set("Authorization", pmAuth).send({ userId: dev._id, projectId: project._id, from: monday, to, hoursPerWeek: 30 });
    expect(first.status).toBe(201);
    expect(first.body.warning).toBeUndefined();
    const second = await api().post("/api/v1/bookings").set("Authorization", pmAuth).send({ userId: dev._id, projectId: project._id, from: monday, to, hoursPerWeek: 20, status: "tentative" });
    expect(second.body.warning).toMatch(/50h\/week/);
    expect((await api().post("/api/v1/bookings").set("Authorization", devAuth).send({ userId: dev._id, projectId: project._id, from: monday, to, hoursPerWeek: 5 })).status).toBe(403);

    const list = await api().get("/api/v1/bookings").set("Authorization", pmAuth);
    expect(list.body).toHaveLength(2);
    const workload = await api().get("/api/v1/insights/workload?weeks=2").set("Authorization", pmAuth);
    const row = workload.body.people.find((p: any) => p.userId === dev._id.toString());
    expect(row.weeks[1].booked).toBe(50);
    expect(row.weeks[1].bookedPercent).toBe(125);

    expect((await api().delete(`/api/v1/bookings/${second.body._id}`).set("Authorization", pmAuth)).status).toBe(204);
  });
});

describe("expenses", () => {
  it("approves expenses, counts them in profitability and bills them on invoices", async () => {
    const pending = await api().post(`/api/v1/projects/${project._id}/expenses`).set("Authorization", devAuth).send({ date: "2030-01-05", category: "travel", description: "Client visit", amount: "1500.50", billable: true });
    expect(pending.status).toBe(201);
    expect(pending.body.status).toBe("pending");
    expect((await api().post(`/api/v1/expenses/${pending.body._id}/decision`).set("Authorization", devAuth).send({ decision: "approved" })).status).toBe(403);
    expect((await api().post(`/api/v1/expenses/${pending.body._id}/decision`).set("Authorization", fnAuth).send({ decision: "rejected" })).status).toBe(400);
    expect((await api().post(`/api/v1/expenses/${pending.body._id}/decision`).set("Authorization", fnAuth).send({ decision: "approved" })).body.status).toBe("approved");
    const own = await api().post(`/api/v1/projects/${project._id}/expenses`).set("Authorization", fnAuth).send({ date: "2030-01-06", description: "Licence", amount: "500", billable: false });
    expect(own.body.status).toBe("approved");

    const list = await api().get(`/api/v1/projects/${project._id}/expenses`).set("Authorization", fnAuth);
    expect(list.body.totals).toMatchObject({ approved: 2000.5, billable: 1500.5 });
    const mine = await api().get(`/api/v1/projects/${project._id}/expenses`).set("Authorization", devAuth);
    expect(mine.body.items).toHaveLength(1);

    const task = await WorkItem.findOne({ projectId: project._id }).lean();
    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task!._id, hours: 10, date: new Date(), billable: true, status: "approved" });
    const profit = await api().get("/api/v1/insights/profitability").set("Authorization", fnAuth);
    const row = profit.body.find((r: any) => r.code === project.code);
    expect(row.revenue).toBe("11500.50");
    expect(row.cost).toBe("6000.50");
    expect(row.expenses).toBe("2000.50");

    const range = { projectId: project._id, from: new Date(Date.now() - 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString(), taxPercent: 0, includeExpenses: true };
    const inv = await api().post("/api/v1/invoices/from-hours").set("Authorization", fnAuth).send(range);
    expect(inv.status).toBe(201);
    expect(inv.body.lines.map((l: any) => l.unit)).toEqual(["hour", "expense"]);
    expect(inv.body.total).toBe("11500.50");
    expect((await Expense.findById(pending.body._id).lean())?.invoiceId?.toString()).toBe(inv.body._id);
    expect((await api().delete(`/api/v1/expenses/${pending.body._id}`).set("Authorization", fnAuth)).status).toBe(422);
    await api().post(`/api/v1/invoices/${inv.body._id}/status`).set("Authorization", fnAuth).send({ status: "void" });
    expect((await Expense.findById(pending.body._id).lean())?.invoiceId).toBeUndefined();
  });
});

describe("proposals", () => {
  it("sends a proposal that becomes a client and project when accepted", async () => {
    const created = await api().post("/api/v1/proposals").set("Authorization", saAuth).send({
      title: "Website rebuild",
      summary: "New marketing site",
      prospect: { name: "Nina Patel", company: "Nimbus Ltd", email: "nina@nimbus.test" },
      workspaceId: ws._id,
      billingModel: "milestone_based",
      taxPercent: 18,
      startDate: "2030-02-01",
      endDate: "2030-04-30",
      lines: [
        { description: "Discovery & design", quantity: 1, rate: "40000", milestone: true },
        { description: "Build & launch", quantity: 2, rate: "30000.50", milestone: true },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.body.number).toMatch(/^PRP-\d{4}-0001$/);
    expect(created.body.subtotal).toBe("100001.00");
    expect(created.body.total).toBe("118001.18");

    const send = await api().post(`/api/v1/proposals/${created.body._id}/send`).set("Authorization", saAuth).send({});
    expect(send.body.sentTo).toBe("nina@nimbus.test");
    expect(sent[0]!.attachments?.[0]?.filename).toBe(`${created.body.number}.pdf`);
    const token = new URL(send.body.link).searchParams.get("token")!;

    const view = await api().get(`/api/v1/public/proposals/${token}`);
    expect(view.status).toBe(200);
    expect(view.body.to.name).toBe("Nimbus Ltd");
    expect(view.body.total).toBe("118001.18");
    expect(JSON.stringify(view.body)).not.toContain("createdBy");

    expect((await api().post(`/api/v1/public/proposals/${token}/accept`).send({ name: "N" })).status).toBe(400);
    expect((await api().post(`/api/v1/public/proposals/${token}/accept`).send({ name: "Nina Patel" })).status).toBe(400);
    const accepted = await api().post(`/api/v1/public/proposals/${token}/accept`).send({ name: "Nina Patel", email: "nina@nimbus.test", agree: true });
    expect(accepted.body.accepted).toBe(true);
    expect((await api().post(`/api/v1/public/proposals/${token}/accept`).send({ name: "Nina Patel", email: "nina@nimbus.test", agree: true })).status).toBe(409);

    const nimbus = await Client.findOne({ orgId: org._id, name: "Nimbus Ltd" }).lean();
    expect(nimbus).toBeTruthy();
    const proj = await Project.findOne({ orgId: org._id, name: "Website rebuild" }).lean();
    expect(proj?.clientId?.toString()).toBe(nimbus!._id.toString());
    expect(proj?.serviceDetails?.contractValue?.toString()).toBe("100001.00");
    expect(proj?.serviceDetails?.sowId).toBe(created.body.number);
    const ms = await Milestone.find({ projectId: proj!._id }).sort({ dueDate: 1 }).lean();
    expect(ms.map((m) => m.billingAmount?.toString())).toEqual(["40000.00", "60001.00"]);
    const after = await api().get(`/api/v1/proposals/${created.body._id}`).set("Authorization", saAuth);
    expect(after.body.status).toBe("accepted");
    expect(after.body.projectId).toBe(proj!._id.toString());
    expect((await api().get("/api/v1/proposals").set("Authorization", devAuth)).body).toHaveLength(0);
  });
});
