import { beforeAll, describe, expect, it } from "vitest";
import { ChangeRequest } from "../modules/change-requests/change-request.model.js";
import { Milestone } from "../modules/milestones/milestone.model.js";
import { RateCard } from "../modules/rate-cards/rate-card.model.js";
import { TimeLog } from "../modules/time-logs/time-log.model.js";
import { Timesheet } from "../modules/timesheets/timesheet.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, project: any, task: any, dev: any, pm: any, fn1: any, fn2: any, sa: any;

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  const client = await createClient(org);
  dev = await createUser(org);
  pm = await createUser(org);
  fn1 = await createUser(org);
  fn2 = await createUser(org);
  sa = await createUser(org);
  project = await createProject(org, ws, { type: "service", clientId: client._id, projectManagerId: pm._id });
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(fn1, "FN", "organization", org._id);
  await bind(fn2, "FN", "organization", org._id);
  await bind(sa, "SA", "organization", org._id);
  task = await WorkItem.create({ key: `${project.code}-1`, title: "Work", type: "task", orgId: org._id, projectId: project._id, dueDate: new Date() });
});

describe("bug fixes", () => {
  it("keeps the approved rates in use while a rate card change waits for approval", async () => {
    const entry = (billRate: string) => [{ designation: "Dev", billRate, costRate: "100.00", effectiveFrom: "2026-01-01" }];
    const created = await api().post("/api/v1/rate-cards").set("Authorization", await tokenFor(fn1)).send({ name: "Std", currency: "INR", entries: entry("1000.00") });
    const id = created.body._id;
    await api().post(`/api/v1/rate-cards/${id}/approve`).set("Authorization", await tokenFor(fn2));

    await api().patch(`/api/v1/rate-cards/${id}`).set("Authorization", await tokenFor(fn1)).send({ entries: entry("1500.00") });
    let card: any = await RateCard.findById(id).lean();
    expect(card.status).toBe("active");
    expect(card.entries[0].billRate.toString()).toBe("1000.00");
    expect(card.pendingChange.entries[0].billRate.toString()).toBe("1500.00");

    expect((await api().post(`/api/v1/rate-cards/${id}/approve`).set("Authorization", await tokenFor(fn1))).status).toBe(403);
    expect((await api().post(`/api/v1/rate-cards/${id}/approve`).set("Authorization", await tokenFor(fn2))).status).toBe(200);
    card = await RateCard.findById(id).lean();
    expect(card.entries[0].billRate.toString()).toBe("1500.00");
    expect(card.pendingChange).toBeUndefined();

    await api().patch(`/api/v1/rate-cards/${id}`).set("Authorization", await tokenFor(fn1)).send({ entries: entry("9.00") });
    expect((await api().post(`/api/v1/rate-cards/${id}/discard-change`).set("Authorization", await tokenFor(fn2))).status).toBe(200);
    card = await RateCard.findById(id).lean();
    expect(card.entries[0].billRate.toString()).toBe("1500.00");
    expect(card.pendingChange).toBeUndefined();
  });

  it("refreshes timesheet status when time logs change", async () => {
    const devAuth = await tokenFor(dev);
    const date = new Date().toISOString().slice(0, 10);
    const a = await api().post("/api/v1/time-logs").set("Authorization", devAuth).send({ workItemId: task._id.toString(), date, hours: 2 });
    const b = await api().post("/api/v1/time-logs").set("Authorization", devAuth).send({ workItemId: task._id.toString(), date, hours: 1 });
    const sheetId = a.body.timesheetId;
    await api().post(`/api/v1/timesheets/${sheetId}/submit`).set("Authorization", devAuth);
    await api().post(`/api/v1/timesheets/${sheetId}/approve`).set("Authorization", await tokenFor(pm)).send({ logIds: [a.body._id] });
    await api().post(`/api/v1/timesheets/${sheetId}/reject`).set("Authorization", await tokenFor(pm)).send({ reason: "Wrong task", logIds: [b.body._id] });
    expect((await Timesheet.findById(sheetId).lean())?.status).toBe("rejected");

    expect((await api().delete(`/api/v1/time-logs/${b.body._id}`).set("Authorization", devAuth)).status).toBeLessThan(300);
    expect((await Timesheet.findById(sheetId).lean())?.status).toBe("approved");
    expect(await TimeLog.countDocuments({ timesheetId: sheetId })).toBe(1);
  });

  it("links cloned milestones to the cloned phases", async () => {
    const source = await createProject(org, ws, { type: "product" });
    const phase = await Milestone.create({ name: "Phase 1", kind: "phase", orgId: org._id, projectId: source._id });
    await Milestone.create({ name: "M1", orgId: org._id, projectId: source._id, phaseId: phase._id });
    const clone = await api().post(`/api/v1/projects/${source._id}/clone`).set("Authorization", await tokenFor(sa)).send({ name: "Copy" });
    expect(clone.status).toBe(201);
    const copied = await Milestone.find({ projectId: clone.body._id }).lean();
    const newPhase = copied.find((m) => m.kind === "phase")!;
    const newMilestone = copied.find((m) => m.name === "M1")!;
    expect(newMilestone.phaseId?.toString()).toBe(newPhase._id.toString());
  });

  it("gives change requests unique numbers when raised at the same time", async () => {
    const auth = await tokenFor(pm);
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => api().post(`/api/v1/projects/${project._id}/change-requests`).set("Authorization", auth).send({ title: `CR ${i}`, description: "x" }))
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const numbers = (await ChangeRequest.find({ projectId: project._id }).lean()).map((c) => c.number).sort();
    expect(numbers).toEqual(["CR-001", "CR-002", "CR-003", "CR-004", "CR-005"]);
  });
});
