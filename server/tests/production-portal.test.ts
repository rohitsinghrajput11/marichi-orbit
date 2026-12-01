import { beforeAll, describe, expect, it } from "vitest";
import { AuthToken } from "../modules/auth/auth-token.model.js";
import { Feedback } from "../modules/client-updates/feedback.model.js";
import { Milestone } from "../modules/milestones/milestone.model.js";
import { Notification } from "../modules/notifications/notification.model.js";
import { Project } from "../modules/projects/project.model.js";
import { TimeLog } from "../modules/time-logs/time-log.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

const DAY = 86400000;
let org: any, project: any, otherProject: any, pm: any, clientUser: any, pmAuth: string, clientAuth: string, done: any, open: any;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  const acme = await createClient(org);
  const other = await createClient(org, "Other");
  pm = await createUser(org, { designation: "Project Manager" });
  project = await createProject(org, ws, { type: "service", clientId: acme._id, status: "active" });
  otherProject = await createProject(org, ws, { type: "service", clientId: other._id, status: "completed" });
  await Project.updateOne({ _id: project._id }, { projectManagerId: pm._id });
  clientUser = await createUser(org, { isExternal: true, clientId: acme._id, isClientAdmin: true });
  await bind(pm, "PM", "project", project._id);
  await bind(clientUser, "CL", "project", project._id);
  pmAuth = await tokenFor(pm);
  clientAuth = await tokenFor(clientUser);
  const base = { orgId: org._id, projectId: project._id };
  await Milestone.create({ ...base, name: "Discovery", kind: "phase", startDate: new Date(Date.now() - 20 * DAY), dueDate: new Date(Date.now() - 5 * DAY), status: "completed", completedAt: new Date(Date.now() - 5 * DAY) });
  done = await Milestone.create({ ...base, name: "Designs signed off", dueDate: new Date(Date.now() - 4 * DAY), status: "completed", completedAt: new Date(Date.now() - 3 * DAY) });
  open = await Milestone.create({ ...base, name: "Launch", dueDate: new Date(Date.now() - DAY), status: "in_progress" });
});

describe("production readiness", () => {
  it("has a health check, request ids and security headers", async () => {
    const res = await api().get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", db: "connected" });
    expect(res.headers["x-request-id"]).toMatch(/^[\w-]{8,}$/);
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["permissions-policy"]).toContain("camera=()");
    expect((await api().get("/api/v1/health").set("X-Request-Id", "trace-12345678")).headers["x-request-id"]).toBe("trace-12345678");
  });

  it("caps login-code emails per account", async () => {
    for (let i = 0; i < 8; i++) {
      expect((await api().post("/api/v1/auth/client/request-otp").send({ email: clientUser.email })).status).toBe(200);
    }
    expect(await AuthToken.countDocuments({ userId: clientUser._id, purpose: "client_otp" })).toBe(5);
  });

  it("allows long picker lists up to 500 and filters a task's time logs", async () => {
    expect((await api().get("/api/v1/projects?limit=500").set("Authorization", pmAuth)).status).toBe(200);
    expect((await api().get("/api/v1/projects?limit=501").set("Authorization", pmAuth)).status).toBe(400);
    const a = await WorkItem.create({ orgId: org._id, projectId: project._id, key: `${project.code}-1`, title: "A", type: "task" });
    const b = await WorkItem.create({ orgId: org._id, projectId: project._id, key: `${project.code}-2`, title: "B", type: "task" });
    const log = { orgId: org._id, projectId: project._id, userId: pm._id, hours: 1, date: new Date() };
    await TimeLog.create({ ...log, workItemId: a._id });
    await TimeLog.create({ ...log, workItemId: b._id });
    const res = await api().get(`/api/v1/time-logs?workItemId=${a._id}`).set("Authorization", pmAuth);
    expect(res.status).toBe(200);
    expect(res.body.map((l: any) => l.workItemId.title)).toEqual(["A"]);
  });
});

describe("client portal timeline and ratings", () => {
  it("shows the plan and lets the client rate completed milestones once", async () => {
    const home = await api().get("/api/v1/portal/home").set("Authorization", clientAuth);
    expect(home.status).toBe(200);
    const timeline = home.body.projects[0].timeline;
    expect(timeline.map((m: any) => m.name)).toEqual(["Discovery", "Designs signed off", "Launch"]);
    expect(timeline.find((m: any) => m.name === "Launch").late).toBe(true);
    expect(home.body.toRate).toEqual([expect.objectContaining({ milestoneId: done._id.toString(), label: "Designs signed off" })]);

    const rate = (body: any) => api().post("/api/v1/portal/ratings").set("Authorization", clientAuth).send(body);
    expect((await rate({ projectId: project._id.toString(), milestoneId: open._id.toString(), rating: 5 })).status).toBe(422);
    expect((await rate({ projectId: project._id.toString(), rating: 5 })).status).toBe(422);
    expect((await rate({ projectId: otherProject._id.toString(), rating: 5 })).status).toBe(404);
    expect((await rate({ projectId: project._id.toString(), milestoneId: done._id.toString(), rating: 6 })).status).toBe(400);
    expect((await rate({ projectId: project._id.toString(), milestoneId: done._id.toString(), rating: 4, comment: "Great work" })).status).toBe(201);
    expect((await rate({ projectId: project._id.toString(), milestoneId: done._id.toString(), rating: 4 })).status).toBe(409);

    const saved = await Feedback.findOne({ milestoneId: done._id }).lean();
    expect(saved).toMatchObject({ rating: 4, comment: "Great work" });
    expect(await Notification.exists({ userId: pm._id, title: /rated ★★★★☆/ })).toBeTruthy();
    expect((await api().get("/api/v1/portal/home").set("Authorization", clientAuth)).body.toRate).toEqual([]);
    expect((await api().post("/api/v1/portal/ratings").set("Authorization", pmAuth).send({ projectId: project._id.toString(), rating: 5 })).status).toBe(403);
  });
});
