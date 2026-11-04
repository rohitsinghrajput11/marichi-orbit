import { beforeAll, describe, expect, it } from "vitest";
import { Notification } from "../modules/notifications/notification.model.js";
import { Project } from "../modules/projects/project.model.js";
import { WorkItemHistory } from "../modules/work-items/work-item-history.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, product: any, service: any, pm: any, tm: any, other: any, clientUser: any, pmAuth: string, tmAuth: string;

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  product = await createProject(org, ws, { type: "product" });
  const client = await createClient(org);
  service = await createProject(org, ws, { type: "service", clientId: client._id });
  pm = await createUser(org);
  tm = await createUser(org);
  other = await createUser(org);
  clientUser = await createUser(org, { email: "client-notifications@example.com", isExternal: true, clientId: client._id });
  for (const project of [product, service]) {
    await bind(pm, "PM", "project", project._id);
    await bind(tm, "TM", "project", project._id);
    await bind(other, "TM", "project", project._id);
  }
  await bind(clientUser, "CL", "project", service._id);
  pmAuth = await tokenFor(pm);
  tmAuth = await tokenFor(tm);
});

const create = (projectId: any, body: any, auth = pmAuth) =>
  api()
    .post(`/api/v1/projects/${projectId}/work-items`)
    .set("Authorization", auth)
    .send({ dueDate: "2026-12-01", ...body });
const update = (id: any, body: any, auth = pmAuth) => api().patch(`/api/v1/work-items/${id}`).set("Authorization", auth).send(body);

describe("hierarchy", () => {
  it("builds Epic → Story → Task → Sub-task and enforces depth and parent types", async () => {
    const epic = await create(product._id, { title: "Epic", type: "epic" });
    expect(epic.status).toBe(201);
    expect(epic.body.key).toMatch(new RegExp(`^${product.code}-\\d+$`));
    const story = await create(product._id, { title: "Story", type: "user_story", parentId: epic.body._id });
    const task = await create(product._id, { title: "Task", type: "task", parentId: story.body._id });
    const sub = await create(product._id, { title: "Sub", type: "subtask", parentId: task.body._id });
    expect(sub.status).toBe(201);
    expect(sub.body.depth).toBe(4);

    expect((await create(product._id, { title: "Bad", type: "subtask", parentId: sub.body._id })).status).toBe(422);
    expect((await create(product._id, { title: "Orphan", type: "subtask" })).status).toBe(422);
    expect((await create(product._id, { title: "Epic under story", type: "epic", parentId: story.body._id })).status).toBe(422);
    expect((await create(product._id, { title: "Deliverable", type: "deliverable" })).status).toBe(422);
  });

  it("prevents moving an item under its own descendant", async () => {
    const epic = await create(product._id, { title: "E", type: "epic" });
    const story = await create(product._id, { title: "S", type: "user_story", parentId: epic.body._id });
    const task = await create(product._id, { title: "T", type: "task", parentId: story.body._id });
    expect((await update(story.body._id, { parentId: task.body._id })).status).toBe(422);
  });

  it("requires due dates on every work item", async () => {
    const missingDate = await api().post(`/api/v1/projects/${service._id}/work-items`).set("Authorization", pmAuth).send({ title: "No date", type: "deliverable" });
    expect(missingDate.status).toBe(400);
    expect((await create(service._id, { title: "Dated", type: "deliverable", dueDate: "2026-12-01" })).status).toBe(201);
  });

  it("locks the project type once the first task exists", async () => {
    const fresh = await createProject(org, ws, { type: "product" });
    await bind(pm, "PM", "project", fresh._id);
    await create(fresh._id, { title: "First", type: "task" }, await tokenFor(pm));
    const locked = await Project.findById(fresh._id);
    expect(locked!.typeLockedAt).toBeTruthy();
    const change = await api().post(`/api/v1/projects/${fresh._id}/change-type`).set("Authorization", await tokenFor(pm)).send({ type: "service", reason: "x" });
    expect(change.status).toBe(403);
  });
});

describe("workflow transitions", () => {
  it("notifies project clients when a work item is completed", async () => {
    const task = await create(service._id, { title: "Client update", type: "task", dueDate: "2026-12-01", assigneeId: tm._id.toString() });
    expect((await update(task.body._id, { status: "in_progress" })).status).toBe(200);
    expect((await update(task.body._id, { status: "done" })).status).toBe(200);

    const notification = await Notification.findOne({ userId: clientUser._id, type: "work_item_completed", entityId: task.body._id }).lean();
    expect(notification?.title).toContain("completed");
    expect(notification?.emailStatus).toBe("logged");
  });

  it("needs an assignee before In Progress and a reason to block", async () => {
    const task = await create(product._id, { title: "Flow", type: "task" });
    expect((await update(task.body._id, { status: "in_progress" })).status).toBe(422);
    expect((await update(task.body._id, { status: "in_progress", assigneeId: tm._id.toString() })).status).toBe(200);
    expect((await update(task.body._id, { status: "blocked" })).status).toBe(422);
    expect((await update(task.body._id, { status: "blocked", blockedReason: "Waiting on API" })).status).toBe(200);
  });

  it("only reviewers move items to Done, after sub-tasks and acceptance criteria", async () => {
    const story = await create(product._id, { title: "Done flow", type: "user_story", assigneeId: tm._id.toString(), acceptanceCriteria: ["Works"] });
    await create(product._id, { title: "Child", type: "task", parentId: story.body._id });
    await update(story.body._id, { status: "in_progress" });
    await update(story.body._id, { status: "in_review" }, tmAuth);

    expect((await update(story.body._id, { status: "done" }, tmAuth)).status).toBe(403);
    const blockedBySubtask = await update(story.body._id, { status: "done" });
    expect(blockedBySubtask.status).toBe(422);
    expect(blockedBySubtask.body.message).toMatch(/sub-item/);
  });

  it("records field history and notifies old and new assignees", async () => {
    const task = await create(product._id, { title: "History", type: "task", assigneeId: tm._id.toString() });
    await update(task.body._id, { assigneeId: other._id.toString(), priority: "high" });
    const history = await WorkItemHistory.find({ workItemId: task.body._id }).sort({ createdAt: 1 });
    const change = history[history.length - 1]!.changes;
    expect(change.map((c) => c.field).sort()).toEqual(["assigneeId", "priority"]);
    expect(change.find((c) => c.field === "priority")!.oldValue).toBe("medium");
    expect(await Notification.countDocuments({ userId: other._id, type: "task_assigned" })).toBeGreaterThan(0);
    expect(await Notification.countDocuments({ userId: tm._id, type: "task_unassigned" })).toBeGreaterThan(0);
  });

  it("lets a Team Member assign only to themselves and blocks sharing", async () => {
    const task = await create(product._id, { title: "Self", type: "task", assigneeId: tm._id.toString() });
    expect((await update(task.body._id, { assigneeId: other._id.toString() }, tmAuth)).status).toBe(403);
    expect((await update(task.body._id, { visibility: "shared" }, tmAuth)).status).toBe(403);
    expect((await create(product._id, { title: "TM create", type: "task" }, tmAuth)).status).toBe(201);
  });
});

describe("dependencies, bulk and import", () => {
  it("rejects circular blocking dependencies", async () => {
    const a = await create(product._id, { title: "A", type: "task" });
    const b = await create(product._id, { title: "B", type: "task" });
    expect((await api().post(`/api/v1/work-items/${a.body._id}/dependencies`).set("Authorization", pmAuth).send({ dependsOnWorkItemId: b.body._id })).status).toBe(201);
    expect((await api().post(`/api/v1/work-items/${b.body._id}/dependencies`).set("Authorization", pmAuth).send({ dependsOnWorkItemId: a.body._id })).status).toBe(422);
  });

  it("validates CSV rows in a dry run and imports valid files", async () => {
    const csv = `title,type,priority,assigneeEmail,dueDate\nGood row,task,high,,2026-12-01\n,task,low,,2026-12-01\nBad type,deliverable,low,,2026-12-01\nUnknown,task,low,ghost@example.com,2026-12-01`;
    const dry = await api().post(`/api/v1/projects/${product._id}/work-items/import`).set("Authorization", pmAuth).send({ csv, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.valid).toBe(1);
    expect(dry.body.invalid).toBe(3);
    expect(dry.body.results[1].errors).toContain("title is required");

    const real = await api().post(`/api/v1/projects/${product._id}/work-items/import`).set("Authorization", pmAuth).send({ csv: "title,type,dueDate\nImported,task,2026-12-01", dryRun: false });
    expect(real.body.results[0].status).toBe("created");
  });

  it("bulk edits and paginates lists", async () => {
    const lines = Array.from({ length: 12 }, (_, i) => `Bulk ${i}`);
    const bulk = await api().post(`/api/v1/projects/${product._id}/work-items/bulk`).set("Authorization", pmAuth).send({ lines, defaults: { dueDate: "2026-12-01" } });
    expect(bulk.body.created).toBe(12);
    const ids = bulk.body.results.slice(0, 3).map((r: any) => r.id);
    const edit = await api().patch(`/api/v1/projects/${product._id}/work-items/bulk`).set("Authorization", pmAuth).send({ ids, changes: { priority: "critical" } });
    expect(edit.body.updated).toBe(3);

    const page = await api().get(`/api/v1/projects/${product._id}/work-items?page=2&limit=5&priority=critical`).set("Authorization", pmAuth);
    expect(page.status).toBe(200);
    expect(page.body.total).toBeGreaterThanOrEqual(3);
    expect(page.body.limit).toBe(5);
    expect((await api().get(`/api/v1/projects/${product._id}/work-items?limit=1000`).set("Authorization", pmAuth)).status).toBe(400);
    expect((await api().post(`/api/v1/projects/${product._id}/work-items/bulk`).set("Authorization", tmAuth).send({ lines: ["x"] })).status).toBe(403);
  });

  it("returns My Work for the assignee", async () => {
    await create(product._id, { title: "Mine", type: "task", assigneeId: tm._id.toString(), dueDate: "2020-01-01" });
    const res = await api().get("/api/v1/work-items/my-work").set("Authorization", tmAuth);
    expect(res.status).toBe(200);
    expect(res.body.some((i: any) => i.title === "Mine" && i.overdue)).toBe(true);
  });
});
