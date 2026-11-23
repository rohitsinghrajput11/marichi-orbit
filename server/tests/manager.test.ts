import { beforeAll, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; attachments?: any[] }[] = [];
vi.mock("../modules/notifications/mailer.js", () => ({
  emailDriver: () => "log",
  deliverEmail: async (to: string, subject: string, _body = "", attachments?: any[]) => {
    sent.push({ to, subject, attachments });
    return "logged";
  },
}));

const { Milestone } = await import("../modules/milestones/milestone.model.js");
const { Project } = await import("../modules/projects/project.model.js");
const { TimeLog } = await import("../modules/time-logs/time-log.model.js");
const { WorkItem } = await import("../modules/work-items/work-item.model.js");
const { RateCard } = await import("../modules/rate-cards/rate-card.model.js");
const { runHealthChecks } = await import("../modules/insights/insight.service.js");
const { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } = await import("./helpers.js");

useTestDatabase();

let org: any, project: any, client: any, dev: any, pm: any, fn: any, fnAuth: string, pmAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  client = await createClient(org);
  await (await import("../modules/clients/client.model.js")).Client.updateOne({ _id: client._id }, { email: "ap@client.test", billingAddress: "1 Main St" });
  dev = await createUser(org, { designation: "Developer", capacityHoursPerWeek: 40 });
  pm = await createUser(org);
  fn = await createUser(org);
  const card = await RateCard.create({ orgId: org._id, name: "Std", status: "active", createdBy: fn._id, entries: [{ designation: "Developer", billRate: "2000.00", costRate: "800.00", effectiveFrom: new Date("2025-01-01") }] });
  project = await createProject(org, ws, { type: "service", clientId: client._id, status: "active" });
  await Project.updateOne(
    { _id: project._id },
    { projectManagerId: pm._id, startDate: new Date(Date.now() - 30 * 86400000), dueDate: new Date(Date.now() + 30 * 86400000), "serviceDetails.rateCardId": card._id, "serviceDetails.billingModel": "time_and_material", "serviceDetails.contractValue": "100000", "serviceDetails.budgetHours": 100, "serviceDetails.currency": "INR" }
  );
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(fn, "FN", "organization", org._id);
  fnAuth = await tokenFor(fn);
  pmAuth = await tokenFor(pm);
});

describe("invoices", () => {
  it("creates an invoice from completed billing milestones, renders a PDF, emails it and can be voided", async () => {
    const m1 = await Milestone.create({ name: "Design", orgId: org._id, projectId: project._id, isBillingMilestone: true, billingAmount: "50000.00", status: "completed", billingStatus: "ready_for_invoice" });
    const m2 = await Milestone.create({ name: "Build", orgId: org._id, projectId: project._id, isBillingMilestone: true, billingAmount: "25000.50", status: "pending", billingStatus: "not_ready" });

    const ready = await api().get(`/api/v1/projects/${project._id}/billable-milestones`).set("Authorization", fnAuth);
    expect(ready.body.map((m: any) => m.name)).toEqual(["Design"]);
    expect((await api().post("/api/v1/invoices/from-milestones").set("Authorization", fnAuth).send({ projectId: project._id, milestoneIds: [m1._id, m2._id] })).status).toBe(422);
    expect((await Milestone.findById(m1._id).lean())?.billingStatus).toBe("ready_for_invoice");

    const created = await api().post("/api/v1/invoices/from-milestones").set("Authorization", fnAuth).send({ projectId: project._id, milestoneIds: [m1._id], taxPercent: 18 });
    expect(created.status).toBe(201);
    expect(created.body.number).toMatch(/^INV-\d{4}-0001$/);
    expect(created.body.subtotal).toBe("50000.00");
    expect(created.body.taxAmount).toBe("9000.00");
    expect(created.body.total).toBe("59000.00");
    expect((await Milestone.findById(m1._id).lean())?.billingStatus).toBe("invoiced");
    expect((await api().post("/api/v1/invoices/from-milestones").set("Authorization", fnAuth).send({ projectId: project._id, milestoneIds: [m1._id] })).status).toBe(422);

    const pdf = await api().get(`/api/v1/invoices/${created.body._id}/pdf`).set("Authorization", fnAuth).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");

    const emailed = await api().post(`/api/v1/invoices/${created.body._id}/email`).set("Authorization", fnAuth).send({});
    expect(emailed.body).toEqual({ sentTo: "ap@client.test", status: "sent" });
    expect(sent.at(-1)?.attachments?.[0]?.filename).toBe(`${created.body.number}.pdf`);

    expect((await api().get("/api/v1/invoices").set("Authorization", pmAuth)).status).toBe(403);
    const voided = await api().post(`/api/v1/invoices/${created.body._id}/status`).set("Authorization", fnAuth).send({ status: "void" });
    expect(voided.body.status).toBe("void");
    expect((await Milestone.findById(m1._id).lean())?.billingStatus).toBe("ready_for_invoice");
    expect((await api().post(`/api/v1/invoices/${created.body._id}/status`).set("Authorization", fnAuth).send({ status: "paid" })).status).toBe(422);
  });

  it("bills approved hours once by rate card", async () => {
    const task = await WorkItem.create({ key: `${project.code}-1`, title: "Build", type: "task", orgId: org._id, projectId: project._id, dueDate: new Date() });
    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 10.5, date: new Date(), billable: true, status: "approved" });
    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 3, date: new Date(), billable: false, status: "approved" });
    const range = { projectId: project._id, from: new Date(Date.now() - 7 * 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString(), taxPercent: 0 };
    const inv = await api().post("/api/v1/invoices/from-hours").set("Authorization", fnAuth).send(range);
    expect(inv.status).toBe(201);
    expect(inv.body.lines).toHaveLength(1);
    expect(inv.body.lines[0].quantity).toBe(10.5);
    expect(inv.body.total).toBe("21000.00");
    expect((await api().post("/api/v1/invoices/from-hours").set("Authorization", fnAuth).send(range)).status).toBe(422);
  });
});

describe("insights", () => {
  it("shows workload per person per week from estimates", async () => {
    const due = new Date(Date.now() + 2 * 86400000);
    await WorkItem.create({ key: `${project.code}-50`, title: "Big job", type: "task", orgId: org._id, projectId: project._id, assigneeId: dev._id, estimateHours: 60, dueDate: due });
    await WorkItem.create({ key: `${project.code}-51`, title: "No estimate", type: "task", orgId: org._id, projectId: project._id, assigneeId: dev._id, dueDate: due });
    const res = await api().get("/api/v1/insights/workload?weeks=2").set("Authorization", pmAuth);
    expect(res.status).toBe(200);
    const row = res.body.people.find((p: any) => p.userId === dev._id.toString());
    expect(row.weeks.reduce((s: number, w: any) => s + w.hours, 0)).toBe(60);
    expect(row.unestimated).toBe(1);
    expect(Math.max(...row.weeks.map((w: any) => w.percent))).toBeGreaterThanOrEqual(100);
    expect((await api().get("/api/v1/insights/workload").set("Authorization", await tokenFor(await createUser(org)))).status).toBe(403);
  });

  it("flags unhealthy projects automatically and notifies the PM", async () => {
    for (let i = 0; i < 4; i++) await WorkItem.create({ key: `${project.code}-7${i}`, title: `Late ${i}`, type: "task", orgId: org._id, projectId: project._id, dueDate: new Date(Date.now() - 5 * 86400000) });
    const check = await api().get(`/api/v1/projects/${project._id}/health-check`).set("Authorization", pmAuth);
    expect(check.body.status).toBe("off_track");
    expect(check.body.reasons.join(" ")).toMatch(/overdue/);
    await runHealthChecks();
    const saved = await Project.findById(project._id).lean();
    expect(saved?.health?.status).toBe("off_track");
    expect(saved?.health?.auto).toBe(true);

    await api().patch(`/api/v1/projects/${project._id}`).set("Authorization", pmAuth).send({ health: { status: "on_track", reason: "Client agreed new dates" } });
    await runHealthChecks();
    expect((await Project.findById(project._id).lean())?.health?.status).toBe("on_track");
  });

  it("reports profitability per service project", async () => {
    const res = await api().get("/api/v1/insights/profitability").set("Authorization", fnAuth);
    expect(res.status).toBe(200);
    const row = res.body.find((r: any) => r.code === project.code);
    expect(row.revenue).toBe("21000.00");
    expect(row.cost).toBe("10800.00");
    expect(row.marginPercent).toBeCloseTo(48.6, 1);
    expect(row.invoiced).toBe(21000);
    expect((await api().get("/api/v1/insights/profitability").set("Authorization", pmAuth)).status).toBe(403);
  });
});
