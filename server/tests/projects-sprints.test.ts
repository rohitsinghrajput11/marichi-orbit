import { beforeAll, describe, expect, it } from "vitest";
import { Milestone } from "../modules/milestones/milestone.model.js";
import { createDefaultTemplates } from "../modules/templates/template.service.js";
import { ProjectTemplate } from "../modules/templates/project-template.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, acme: any, pg: any, pm: any, pgAuth: string;

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  acme = await createClient(org);
  pg = await createUser(org);
  pm = await createUser(org);
  await bind(pg, "PG", "workspace", ws._id);
  pgAuth = await tokenFor(pg);
  await createDefaultTemplates(org._id);
});

describe("projects", () => {
  it("validates type-specific mandatory fields", async () => {
    const noClient = await api().post("/api/v1/projects").set("Authorization", pgAuth).send({ name: "Svc", type: "service", workspaceId: ws._id.toString(), startDate: "2026-11-01", dueDate: "2027-01-31", serviceDetails: { sowId: "SOW-9", billingModel: "fixed_price", contractValue: "500000" } });
    expect(noClient.status).toBe(400);
    const noProductFields = await api().post("/api/v1/projects").set("Authorization", pgAuth).send({ name: "Prd", type: "product", workspaceId: ws._id.toString() });
    expect(noProductFields.status).toBe(400);
    const badDates = await api().post("/api/v1/projects").set("Authorization", pgAuth).send({ name: "Prd", type: "product", workspaceId: ws._id.toString(), startDate: "2026-12-01", dueDate: "2026-11-01", productDetails: { productLine: "Core", releaseVersion: "2.0", targetQuarter: "2027-Q1" } });
    expect(badDates.status).toBe(400);
  });

  it("creates a service project from a template with an auto code and PM binding", async () => {
    const template = await ProjectTemplate.findOne({ orgId: org._id, projectType: "service" });
    const res = await api()
      .post("/api/v1/projects")
      .set("Authorization", pgAuth)
      .send({
        name: "Acme website",
        type: "service",
        workspaceId: ws._id.toString(),
        clientId: acme._id.toString(),
        projectManagerId: pm._id.toString(),
        templateId: template!._id.toString(),
        startDate: "2026-11-01",
        dueDate: "2027-02-28",
        serviceDetails: { sowId: "SOW-77", billingModel: "fixed_price", contractValue: "750000.00", budgetHours: 300 },
      });
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^SVC-\d{3}$/);
    expect(await Milestone.countDocuments({ projectId: res.body._id })).toBe(3);
    expect(await WorkItem.countDocuments({ projectId: res.body._id })).toBe(4);

    const pmView = await api().get(`/api/v1/projects/${res.body._id}`).set("Authorization", await tokenFor(pm));
    expect(pmView.status).toBe(200);

    const duplicate = await api().post("/api/v1/projects").set("Authorization", pgAuth).send({ name: "Dup", code: res.body.code, type: "product", workspaceId: ws._id.toString(), productDetails: { productLine: "Core", releaseVersion: "1", targetQuarter: "2027-Q1" } });
    expect(duplicate.status).toBe(409);
  });

  it("enforces lifecycle transitions, archive and clone", async () => {
    const project = await createProject(org, ws, { status: "draft" });
    const update = (status: string) => api().patch(`/api/v1/projects/${project._id}`).set("Authorization", pgAuth).send({ status });
    expect((await update("completed")).status).toBe(422);
    expect((await update("planned")).status).toBe(200);
    expect((await update("active")).status).toBe(200);

    const archived = await api().post(`/api/v1/projects/${project._id}/archive`).set("Authorization", pgAuth);
    expect(archived.body.status).toBe("archived");
    expect((await api().patch(`/api/v1/projects/${project._id}`).set("Authorization", pgAuth).send({ name: "x" })).status).toBe(403);
    const restored = await api().post(`/api/v1/projects/${project._id}/unarchive`).set("Authorization", pgAuth);
    expect(restored.body.status).toBe("active");

    await WorkItem.create({ key: `${project.code}-1`, title: "Copy me", type: "task", orgId: org._id, projectId: project._id });
    const clone = await api().post(`/api/v1/projects/${project._id}/clone`).set("Authorization", pgAuth).send({ name: "Cloned" });
    expect(clone.status).toBe(201);
    expect(clone.body.status).toBe("draft");
    expect(await WorkItem.countDocuments({ projectId: clone.body._id, title: "Copy me" })).toBe(1);
  });
});

describe("sprints and releases", () => {
  it("plans, starts and closes a sprint, rolling unfinished items to the next sprint", async () => {
    const project = await createProject(org, ws, { type: "product" });
    await bind(pm, "PM", "project", project._id);
    const auth = await tokenFor(pm);
    const s1 = await api().post(`/api/v1/projects/${project._id}/sprints`).set("Authorization", auth).send({ name: "Sprint 1", goal: "MVP", startDate: new Date(Date.now() - 3 * 86400000).toISOString(), endDate: new Date(Date.now() + 10 * 86400000).toISOString() });
    const s2 = await api().post(`/api/v1/projects/${project._id}/sprints`).set("Authorization", auth).send({ name: "Sprint 2", startDate: new Date(Date.now() + 11 * 86400000).toISOString(), endDate: new Date(Date.now() + 25 * 86400000).toISOString() });
    expect(s1.status).toBe(201);

    const done = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", auth).send({ title: "Done story", type: "user_story", dueDate: "2026-12-01", storyPoints: 5, assigneeId: pm._id.toString() });
    const open = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", auth).send({ title: "Open story", type: "user_story", dueDate: "2026-12-01", storyPoints: 3 });
    const epic = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", auth).send({ title: "Epic", type: "epic", dueDate: "2026-12-01" });

    expect((await api().post(`/api/v1/sprints/${s1.body._id}/items`).set("Authorization", auth).send({ itemIds: [epic.body._id] })).status).toBe(422);
    const planned = await api().post(`/api/v1/sprints/${s1.body._id}/items`).set("Authorization", auth).send({ itemIds: [done.body._id, open.body._id] });
    expect(planned.body.total).toBe(8);

    const started = await api().post(`/api/v1/sprints/${s1.body._id}/start`).set("Authorization", auth);
    expect(started.body.committedPoints).toBe(8);
    expect((await api().post(`/api/v1/sprints/${s2.body._id}/start`).set("Authorization", auth)).status).toBe(409);

    await api().patch(`/api/v1/work-items/${done.body._id}`).set("Authorization", auth).send({ status: "in_progress" });
    await api().patch(`/api/v1/work-items/${done.body._id}`).set("Authorization", auth).send({ status: "done" });

    const board = await api().get(`/api/v1/sprints/${s1.body._id}/board`).set("Authorization", auth);
    expect(board.body.progress.done).toBe(5);
    const burndown = await api().get(`/api/v1/sprints/${s1.body._id}/burndown`).set("Authorization", auth);
    expect(burndown.status).toBe(200);
    expect(burndown.body.days.at(-1).remaining).toBe(3);

    const closed = await api().post(`/api/v1/sprints/${s1.body._id}/close`).set("Authorization", auth).send({ rollover: "next_sprint", nextSprintId: s2.body._id });
    expect(closed.body.rolledOver).toBe(1);
    expect((await WorkItem.findById(open.body._id))!.sprintId!.toString()).toBe(s2.body._id);
    const velocity = await api().get(`/api/v1/projects/${project._id}/velocity`).set("Authorization", auth);
    expect(velocity.body.sprints[0].completed).toBe(5);
  });

  it("reports release readiness and requires approval before shipping", async () => {
    const project = await createProject(org, ws, { type: "product" });
    const release = await api().post(`/api/v1/projects/${project._id}/releases`).set("Authorization", pgAuth).send({ name: "Spring", version: "2.0.0" });
    expect(release.status).toBe(201);
    await WorkItem.create({ key: `${project.code}-1`, title: "Crash", type: "bug", severity: "critical", status: "todo", orgId: org._id, projectId: project._id, releaseId: release.body._id });
    const readiness = await api().get(`/api/v1/releases/${release.body._id}/readiness`).set("Authorization", pgAuth);
    expect(readiness.body.ready).toBe(false);
    expect(readiness.body.openBugs.critical).toBe(1);
    expect((await api().post(`/api/v1/releases/${release.body._id}/approve`).set("Authorization", pgAuth)).status).toBe(422);
    expect((await api().post(`/api/v1/releases/${release.body._id}/ship`).set("Authorization", pgAuth)).status).toBe(422);
  });
});
