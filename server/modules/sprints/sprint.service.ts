import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, loadVisibleProject, workItemFilter } from "../roles/authorization.service.js";
import { WorkItemHistory } from "../work-items/work-item-history.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Sprint } from "./sprint.model.js";

const DONE = ["done", "accepted"];
const SPRINT_TYPES = ["user_story", "feature", "task", "bug"];
const DAY = 24 * 60 * 60 * 1000;

function requireProduct(project: any) {
  if (project.type !== "product") throw new HttpError(422, "Sprints are only available on product projects");
}

async function loadSprint(user: AuthUser, sprintId: string) {
  const sprint = await Sprint.findOne({ _id: sprintId, orgId: user.orgId });
  if (!sprint) throw new HttpError(404, "Sprint not found");
  const project = await loadVisibleProject(user, sprint.projectId.toString());
  return { sprint, project };
}

async function sprintPoints(sprintId: any) {
  const items = await WorkItem.find({ sprintId, archivedAt: null, status: { $ne: "cancelled" } }).select("storyPoints status").lean();
  return {
    total: items.reduce((sum, i) => sum + (i.storyPoints ?? 0), 0),
    done: items.filter((i) => DONE.includes(i.status)).reduce((sum, i) => sum + (i.storyPoints ?? 0), 0),
    count: items.length,
  };
}

export async function listSprints(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  requireProduct(project);
  const sprints = await Sprint.find({ projectId: project._id }).sort({ startDate: 1 }).lean();
  const result = [];
  for (const sprint of sprints) result.push({ ...sprint, points: await sprintPoints(sprint._id) });
  return result;
}

export async function createSprint(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  requireProduct(project);
  await authorize(user, "sprint.manage", { project });
  if (new Date(data.endDate) <= new Date(data.startDate)) throw new HttpError(400, "End date must be after start date");
  const sprint = await Sprint.create({ ...data, orgId: user.orgId, projectId: project._id });
  await recordAudit({ user, action: "sprint.created", entityType: "Sprint", entityId: sprint._id, projectId: project._id });
  return sprint;
}

export async function updateSprint(user: AuthUser, sprintId: string, data: any) {
  const { sprint, project } = await loadSprint(user, sprintId);
  await authorize(user, "sprint.manage", { project });
  if (sprint.status === "completed") throw new HttpError(422, "Closed sprints cannot be edited");
  for (const field of ["name", "goal", "startDate", "endDate"]) {
    if (data[field] !== undefined) sprint.set(field, data[field]);
  }
  if (sprint.endDate <= sprint.startDate) throw new HttpError(400, "End date must be after start date");
  await sprint.save();
  return sprint;
}

export async function addItems(user: AuthUser, sprintId: string, itemIds: string[]) {
  const { sprint, project } = await loadSprint(user, sprintId);
  await authorize(user, "sprint.manage", { project });
  if (sprint.status === "completed") throw new HttpError(422, "Cannot add items to a closed sprint");
  const items = await WorkItem.find({ _id: { $in: itemIds }, projectId: project._id, archivedAt: null }).lean();
  if (items.length !== itemIds.length) throw new HttpError(400, "All items must belong to this project");
  const invalid = items.filter((i) => !SPRINT_TYPES.includes(i.type) || DONE.includes(i.status) || i.status === "cancelled");
  if (invalid.length) throw new HttpError(422, `Items cannot be planned: ${invalid.map((i) => i.key).join(", ")}`);

  for (const item of items) {
    if (item.sprintId?.toString() === sprintId) continue;
    await WorkItem.updateOne({ _id: item._id }, { sprintId: sprint._id });
    await WorkItemHistory.create({ workItemId: item._id, projectId: project._id, actorId: user.id, changes: [{ field: "sprintId", oldValue: item.sprintId ?? null, newValue: sprint._id }] });
  }
  return sprintPoints(sprint._id);
}

export async function removeItems(user: AuthUser, sprintId: string, itemIds: string[]) {
  const { sprint, project } = await loadSprint(user, sprintId);
  await authorize(user, "sprint.manage", { project });
  const items = await WorkItem.find({ _id: { $in: itemIds }, sprintId: sprint._id }).lean();
  for (const item of items) {
    await WorkItem.updateOne({ _id: item._id }, { $unset: { sprintId: 1 } });
    await WorkItemHistory.create({ workItemId: item._id, projectId: project._id, actorId: user.id, changes: [{ field: "sprintId", oldValue: sprint._id, newValue: null }] });
  }
  return sprintPoints(sprint._id);
}

export async function startSprint(user: AuthUser, sprintId: string) {
  const { sprint, project } = await loadSprint(user, sprintId);
  await authorize(user, "sprint.manage", { project });
  if (sprint.status !== "planned") throw new HttpError(422, "Only planned sprints can be started");
  if (await Sprint.exists({ projectId: project._id, status: "active" })) throw new HttpError(409, "Another sprint is already active");
  const points = await sprintPoints(sprint._id);
  sprint.status = "active";
  sprint.committedPoints = points.total;
  await sprint.save();
  await recordAudit({ user, action: "sprint.started", entityType: "Sprint", entityId: sprint._id, projectId: project._id, metadata: { committedPoints: points.total } });
  return sprint;
}

export async function closeSprint(user: AuthUser, sprintId: string, data: any) {
  const { sprint, project } = await loadSprint(user, sprintId);
  await authorize(user, "sprint.manage", { project });
  if (sprint.status !== "active") throw new HttpError(422, "Only active sprints can be closed");

  let nextSprint = null;
  if (data.rollover === "next_sprint") {
    nextSprint = await Sprint.findOne({ _id: data.nextSprintId, projectId: project._id, status: "planned" });
    if (!nextSprint) throw new HttpError(400, "Next sprint must be a planned sprint in this project");
  }

  const points = await sprintPoints(sprint._id);
  const unfinished = await WorkItem.find({ sprintId: sprint._id, status: { $nin: [...DONE, "cancelled"] } }).lean();
  for (const item of unfinished) {
    await WorkItem.updateOne({ _id: item._id }, nextSprint ? { sprintId: nextSprint._id } : { $unset: { sprintId: 1 } });
    await WorkItemHistory.create({ workItemId: item._id, projectId: project._id, actorId: user.id, changes: [{ field: "sprintId", oldValue: sprint._id, newValue: nextSprint?._id ?? null }] });
  }

  sprint.status = "completed";
  sprint.completedPoints = points.done;
  sprint.closedAt = new Date();
  await sprint.save();
  await recordAudit({ user, action: "sprint.closed", entityType: "Sprint", entityId: sprint._id, projectId: project._id, metadata: { completedPoints: points.done, rolledOver: unfinished.length } });
  return { sprint, rolledOver: unfinished.length, destination: nextSprint ? "next_sprint" : "backlog" };
}

export async function getBoard(user: AuthUser, sprintId: string) {
  const { sprint, project } = await loadSprint(user, sprintId);
  const access = await workItemFilter(user, project);
  const items = await WorkItem.find({ sprintId: sprint._id, archivedAt: null, ...(access ?? { _id: null }) })
    .select("key title type status priority assigneeId storyPoints dueDate")
    .populate("assigneeId", "name")
    .lean();
  const columns: Record<string, any[]> = {};
  for (const status of ["todo", "in_progress", "in_review", "blocked", "done"]) columns[status] = [];
  for (const item of items) (columns[item.status] ??= []).push(item);
  const points = await sprintPoints(sprint._id);
  return {
    sprint,
    columns,
    progress: { ...points, percent: points.total ? Math.round((points.done / points.total) * 100) : 0 },
  };
}

export async function getBurndown(user: AuthUser, sprintId: string) {
  const { sprint } = await loadSprint(user, sprintId);
  const sprintKey = sprint._id.toString();

  const historyItemIds = await WorkItemHistory.find({
    $or: [{ "changes.field": "sprintId", "changes.newValue": sprint._id }, { "changes.field": "sprintId", "changes.oldValue": sprint._id }],
  }).distinct("workItemId");
  const currentIds = await WorkItem.find({ sprintId: sprint._id }).distinct("_id");
  const itemIds = [...new Set([...historyItemIds, ...currentIds].map(String))];
  const histories = await WorkItemHistory.find({ workItemId: { $in: itemIds } }).sort({ createdAt: 1 }).lean();

  const end = new Date(Math.min(sprint.endDate.getTime(), Date.now()));
  const days: { date: string; remaining: number; ideal: number }[] = [];
  const totalDays = Math.max(1, Math.ceil((sprint.endDate.getTime() - sprint.startDate.getTime()) / DAY));

  for (let day = 0; sprint.startDate.getTime() + day * DAY <= end.getTime() + DAY - 1; day++) {
    const cutoff = new Date(sprint.startDate.getTime() + (day + 1) * DAY);
    let remaining = 0;
    for (const itemId of itemIds) {
      const state: Record<string, any> = {};
      for (const entry of histories) {
        if (entry.workItemId.toString() !== itemId || entry.createdAt > cutoff) continue;
        for (const change of entry.changes) state[change.field] = change.newValue;
      }
      const inSprint = state.sprintId && state.sprintId.toString() === sprintKey;
      if (inSprint && !DONE.includes(state.status) && state.status !== "cancelled") remaining += Number(state.storyPoints ?? 0);
    }
    days.push({
      date: new Date(sprint.startDate.getTime() + day * DAY).toISOString().slice(0, 10),
      remaining,
      ideal: Math.max(0, Math.round((sprint.committedPoints * (1 - (day + 1) / totalDays)) * 10) / 10),
    });
  }
  return { sprintId: sprint._id, committedPoints: sprint.committedPoints, days };
}

export async function getVelocity(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  requireProduct(project);
  const sprints = await Sprint.find({ projectId: project._id, status: "completed" }).sort({ closedAt: 1 }).lean();
  const recent = sprints.slice(-6);
  const average = recent.length ? Math.round((recent.reduce((s, x) => s + x.completedPoints, 0) / recent.length) * 10) / 10 : 0;
  return {
    sprints: sprints.map((s) => ({ id: s._id, name: s.name, committed: s.committedPoints, completed: s.completedPoints })),
    averageVelocity: average,
  };
}
