import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, task: any, member: any, pm: any, finance: any, outsider: any;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  project = await createProject(org, ws, { type: "service", clientId: (await createClient(org))._id });
  member = await createUser(org);
  pm = await createUser(org);
  finance = await createUser(org, { department: "finance" });
  outsider = await createUser(org);
  await bind(member, "TM", "project", project._id);
  await bind(pm, "PM", "project", project._id);
  await bind(finance, "FN", "organization", org._id);
  task = await WorkItem.create({ key: `${project.code}-1`, title: "Build", type: "task", orgId: org._id, projectId: project._id, assigneeId: member._id, dueDate: new Date(), billable: true });
});

const today = () => new Date().toISOString().slice(0, 10);

describe("time logs", () => {
  it("validates hours, dates and access", async () => {
    const auth = await tokenFor(member);
    expect((await api().post("/api/v1/time-logs").set("Authorization", auth).send({ workItemId: task._id.toString(), date: today(), hours: 30 })).status).toBe(400);
    expect((await api().post("/api/v1/time-logs").set("Authorization", auth).send({ workItemId: task._id.toString(), date: "2099-01-01", hours: 2 })).status).toBe(422);
    expect((await api().post("/api/v1/time-logs").set("Authorization", await tokenFor(outsider)).send({ workItemId: task._id.toString(), date: today(), hours: 2 })).status).toBe(404);
  });
});

describe("timesheet approval", () => {
  let timesheetId: string;
  let logId: string;

  it("submits, blocks self-approval, approves and locks", async () => {
    const memberAuth = await tokenFor(member);
    const log = await api().post("/api/v1/time-logs").set("Authorization", memberAuth).send({ workItemId: task._id.toString(), date: today(), hours: 6, description: "API work" });
    expect(log.status).toBe(201);
    expect(log.body.billable).toBe(true);
    logId = log.body._id;
    timesheetId = log.body.timesheetId;

    const submitted = await api().post(`/api/v1/timesheets/${timesheetId}/submit`).set("Authorization", memberAuth);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe("submitted");

    expect((await api().patch(`/api/v1/time-logs/${logId}`).set("Authorization", memberAuth).send({ hours: 7 })).status).toBe(422);
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/approve`).set("Authorization", memberAuth).send({})).status).toBe(403);
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/approve`).set("Authorization", await tokenFor(outsider)).send({})).status).toBe(403);

    const queue = await api().get("/api/v1/timesheets/approval-queue").set("Authorization", await tokenFor(pm));
    expect(queue.body.map((q: any) => q.timesheetId)).toContain(timesheetId);

    const approved = await api().post(`/api/v1/timesheets/${timesheetId}/approve`).set("Authorization", await tokenFor(pm)).send({});
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe("approved");
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/approve`).set("Authorization", await tokenFor(pm)).send({})).status).toBe(422);
    expect((await api().delete(`/api/v1/time-logs/${logId}`).set("Authorization", memberAuth)).status).toBe(422);
    expect(await AuditEvent.countDocuments({ action: "timesheet.approved", entityId: timesheetId })).toBe(1);
  });

  it("prevents a PM from approving their own timesheet", async () => {
    const pmAuth = await tokenFor(pm);
    const log = await api().post("/api/v1/time-logs").set("Authorization", pmAuth).send({ workItemId: task._id.toString(), date: today(), hours: 1 });
    await api().post(`/api/v1/timesheets/${log.body.timesheetId}/submit`).set("Authorization", pmAuth);
    expect((await api().post(`/api/v1/timesheets/${log.body.timesheetId}/approve`).set("Authorization", pmAuth).send({})).status).toBe(403);
  });

  it("only Finance can unlock, and a reason is mandatory", async () => {
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/unlock`).set("Authorization", await tokenFor(pm)).send({ reason: "fix hours" })).status).toBe(403);
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/unlock`).set("Authorization", await tokenFor(finance)).send({})).status).toBe(400);
    expect((await api().get("/api/v1/timesheets/unlockable").set("Authorization", await tokenFor(pm))).status).toBe(403);
    const unlockable = await api().get("/api/v1/timesheets/unlockable").set("Authorization", await tokenFor(finance));
    expect(unlockable.body.map((t: any) => t.timesheetId)).toContain(timesheetId);
    const unlocked = await api().post(`/api/v1/timesheets/${timesheetId}/unlock`).set("Authorization", await tokenFor(finance)).send({ reason: "Wrong project code" });
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.status).toBe("draft");
    expect((await api().patch(`/api/v1/time-logs/${logId}`).set("Authorization", await tokenFor(member)).send({ hours: 5 })).status).toBe(200);
    expect(await AuditEvent.countDocuments({ action: "timesheet.unlocked" })).toBe(1);
  });

  it("rejects with a reason and allows correction and resubmission", async () => {
    const memberAuth = await tokenFor(member);
    await api().post(`/api/v1/timesheets/${timesheetId}/submit`).set("Authorization", memberAuth);
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/reject`).set("Authorization", await tokenFor(pm)).send({})).status).toBe(400);
    const rejected = await api().post(`/api/v1/timesheets/${timesheetId}/reject`).set("Authorization", await tokenFor(pm)).send({ reason: "Split by task" });
    expect(rejected.body.status).toBe("rejected");
    expect(rejected.body.history.at(-1).reason).toBe("Split by task");
    expect((await api().patch(`/api/v1/time-logs/${logId}`).set("Authorization", memberAuth).send({ hours: 4 })).status).toBe(200);
    expect((await api().post(`/api/v1/timesheets/${timesheetId}/submit`).set("Authorization", memberAuth)).status).toBe(200);
  });
});
