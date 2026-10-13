import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { Comment } from "../comments/comment.model.js";
import { getProjectBudget } from "../finance/finance.service.js";
import { Milestone } from "../milestones/milestone.model.js";
import { notify } from "../notifications/notification.service.js";
import { Risk } from "../risks/risk.model.js";
import { authorize, can, loadVisibleProject, visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { approvalQueue } from "../timesheets/timesheet.service.js";
import { weekStart } from "../time-logs/time-log.service.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { WorkItemDependency } from "../work-items/work-item-dependency.model.js";
import { WorkItemHistory } from "../work-items/work-item-history.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { myWork, sanitizeWorkItem } from "../work-items/work-item.service.js";
import { toCsv } from "./csv.js";
import { StatusReport } from "./status-report.model.js";

const DAY = 24 * 60 * 60 * 1000;
const OPEN = { $nin: ["done", "cancelled", "accepted"] };
const DONE = ["done", "accepted"];

async function progressOf(projectId: any, access: Record<string, any> = {}) {
  const [total, done, overdue, blocked] = await Promise.all([
    WorkItem.countDocuments({ projectId, archivedAt: null, status: { $ne: "cancelled" }, ...access }),
    WorkItem.countDocuments({ projectId, archivedAt: null, status: { $in: DONE }, ...access }),
    WorkItem.countDocuments({ projectId, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() }, ...access }),
    WorkItem.countDocuments({ projectId, archivedAt: null, status: "blocked", ...access }),
  ]);
  return { total, done, overdue, blocked, percent: total ? Math.round((done / total) * 100) : 0 };
}

export async function dashboard(user: AuthUser) {
  const work = await myWork(user, {});
  const result: Record<string, any> = {
    myWork: { open: work.length, overdue: work.filter((w: any) => w.overdue).length, dueThisWeek: work.filter((w: any) => w.dueDate && new Date(w.dueDate).getTime() < Date.now() + 7 * DAY).length },
  };

  const projects = await visibleProjects(user, { status: { $nin: ["archived", "cancelled"] } });
  if (user.isExternal) {
    result.projects = [];
    for (const project of projects) {
      const access = await workItemFilter(user, project);
      if (access === null) continue;
      result.projects.push({ _id: project._id, code: project.code, name: project.name, status: project.status, progress: await progressOf(project._id, access) });
    }
    return result;
  }

  const queue = await approvalQueue(user);
  if (queue.length) result.pendingTimesheetApprovals = queue.length;

  const managed = projects.filter((p) => p.projectManagerId?.toString() === user.id || p.ownerId?.toString() === user.id);
  if (managed.length) {
    result.managedProjects = [];
    for (const project of managed) result.managedProjects.push({ _id: project._id, code: project.code, name: project.name, health: project.health?.status, progress: await progressOf(project._id) });
  }

  if (await can(user, "report.view.portfolio")) {
    result.portfolio = {
      total: projects.length,
      byStatus: countBy(projects, (p) => p.status),
      byHealth: countBy(projects, (p) => p.health?.status ?? "on_track"),
      byType: countBy(projects, (p) => p.type),
    };
  }

  if (await can(user, "report.view.financial")) {
    result.budgetAlerts = projects
      .filter((p) => p.type === "service" && (p.serviceDetails?.alertsSent?.length ?? 0) > 0)
      .map((p) => ({ _id: p._id, code: p.code, highestThreshold: Math.max(...(p.serviceDetails!.alertsSent as number[])) }));
    result.billingMilestonesReady = await Milestone.countDocuments({ orgId: user.orgId, billingStatus: "ready_for_invoice" });
  }
  return result;
}

function countBy<T>(items: T[], key: (item: T) => string) {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}

export async function portfolio(user: AuthUser, query: any) {
  await authorize(user, "report.view.portfolio", query.workspaceId ? { workspaceId: query.workspaceId } : query.clientId ? { clientId: query.clientId } : {});
  const filter: Record<string, any> = { status: { $ne: "archived" } };
  if (query.workspaceId) filter.workspaceId = query.workspaceId;
  if (query.clientId) filter.clientId = query.clientId;
  if (query.type) filter.type = query.type;
  const projects = await visibleProjects(user, filter);
  const owners = new Map((await User.find({ _id: { $in: projects.map((p) => p.ownerId) } }).select("name").lean()).map((u) => [u._id.toString(), u.name]));

  const rows = [];
  for (const project of projects) {
    const milestones = await Milestone.find({ projectId: project._id }).select("status dueDate").lean();
    rows.push({
      _id: project._id,
      code: project.code,
      name: project.name,
      type: project.type,
      status: project.status,
      health: project.health?.status ?? "on_track",
      owner: owners.get(project.ownerId?.toString() ?? ""),
      dueDate: project.dueDate,
      progress: await progressOf(project._id),
      milestones: { total: milestones.length, completed: milestones.filter((m) => m.status === "completed").length, late: milestones.filter((m) => m.status !== "completed" && m.dueDate && m.dueDate < new Date()).length },
    });
  }
  return {
    summary: { total: rows.length, byType: countBy(rows, (r) => r.type), byStatus: countBy(rows, (r) => r.status), byHealth: countBy(rows, (r) => r.health) },
    projects: rows,
  };
}

export async function projectSummary(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.view.project", { project });
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const statusCounts = await WorkItem.aggregate([{ $match: { projectId: project._id, archivedAt: null, ...access } }, { $group: { _id: "$status", count: { $sum: 1 } } }]);
  const milestones = await Milestone.find({ projectId: project._id }).sort({ dueDate: 1 }).lean();
  const milestoneRows = [];
  for (const m of milestones) {
    const [total, done] = await Promise.all([
      WorkItem.countDocuments({ milestoneId: m._id, archivedAt: null, status: { $ne: "cancelled" } }),
      WorkItem.countDocuments({ milestoneId: m._id, archivedAt: null, status: { $in: DONE } }),
    ]);
    milestoneRows.push({ _id: m._id, name: m.name, kind: m.kind, dueDate: m.dueDate, status: m.status, completion: total ? Math.round((done / total) * 100) : 0 });
  }

  const result: Record<string, any> = {
    project: { _id: project._id, code: project.code, name: project.name, type: project.type, status: project.status },
    progress: await progressOf(project._id, access),
    statusBreakdown: Object.fromEntries(statusCounts.map((s) => [s._id, s.count])),
    milestones: milestoneRows,
  };
  if (!user.isExternal) {
    result.health = project.health;
    result.openRisks = await Risk.countDocuments({ projectId: project._id, status: "open" });
    if (await can(user, "budget.view", { project })) result.budget = await getProjectBudget(user, projectId);
  }
  return result;
}

export async function workload(user: AuthUser, query: any) {
  const projects = query.projectId ? [await loadVisibleProject(user, query.projectId)] : await visibleProjects(user, { status: { $in: ["planned", "active"] } });
  if (query.projectId) await authorize(user, "report.view.project", { project: projects[0] });
  else await authorize(user, "report.view.portfolio");
  const from = weekStart(query.from ?? new Date());
  const weeks = query.weeks ?? 4;
  const to = new Date(from.getTime() + weeks * 7 * DAY);

  const items = await WorkItem.find({ projectId: { $in: projects.map((p) => p._id) }, archivedAt: null, status: OPEN, assigneeId: { $ne: null }, dueDate: { $gte: from, $lt: to } })
    .select("assigneeId dueDate estimateHours")
    .lean();
  const users = await User.find({ _id: { $in: items.map((i) => i.assigneeId) } }).select("name capacityHoursPerWeek").lean();

  return users.map((u) => {
    const mine = items.filter((i) => i.assigneeId!.toString() === u._id.toString());
    return {
      userId: u._id,
      name: u.name,
      capacityHoursPerWeek: u.capacityHoursPerWeek ?? 40,
      weeks: Array.from({ length: weeks }, (_, w) => {
        const start = new Date(from.getTime() + w * 7 * DAY);
        const end = new Date(start.getTime() + 7 * DAY);
        const hours = mine.filter((i) => i.dueDate! >= start && i.dueDate! < end).reduce((s, i) => s + (i.estimateHours ?? 0), 0);
        return { weekStart: start.toISOString().slice(0, 10), assignedHours: hours, overCapacity: hours > (u.capacityHoursPerWeek ?? 40) };
      }),
    };
  });
}

export async function timeline(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const items = await WorkItem.find({ projectId: project._id, archivedAt: null, ...access }).select("key title type status startDate dueDate assigneeId parentId estimateHours").lean();
  const ids = items.map((i) => i._id);
  const dependencies = user.isExternal ? [] : await WorkItemDependency.find({ workItemId: { $in: ids }, dependsOnWorkItemId: { $in: ids }, type: "blocks" }).lean();

  const duration = (i: any) => (i.startDate && i.dueDate ? Math.max(1, Math.round((i.dueDate.getTime() - i.startDate.getTime()) / DAY)) : Math.max(1, Math.ceil((i.estimateHours ?? 8) / 8)));
  const blockers = new Map<string, string[]>();
  for (const d of dependencies) {
    const key = d.workItemId.toString();
    blockers.set(key, [...(blockers.get(key) ?? []), d.dependsOnWorkItemId.toString()]);
  }
  const memo = new Map<string, { length: number; path: string[] }>();
  const longest = (id: string): { length: number; path: string[] } => {
    if (memo.has(id)) return memo.get(id)!;
    const item = items.find((i) => i._id.toString() === id)!;
    let best = { length: 0, path: [] as string[] };
    for (const b of blockers.get(id) ?? []) {
      const candidate = longest(b);
      if (candidate.length > best.length) best = candidate;
    }
    const result = { length: best.length + duration(item), path: [...best.path, id] };
    memo.set(id, result);
    return result;
  };
  let critical = { length: 0, path: [] as string[] };
  for (const item of items) {
    const candidate = longest(item._id.toString());
    if (candidate.length > critical.length) critical = candidate;
  }

  const milestones = await Milestone.find({ projectId: project._id }).select("name dueDate status kind").lean();
  return { items: items.map((i) => sanitizeWorkItem(user, i)), dependencies, milestones, criticalPath: { durationDays: critical.length, itemIds: critical.path } };
}

export async function calendar(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const from = query.from ?? new Date(Date.now() - 30 * DAY);
  const to = query.to ?? new Date(Date.now() + 60 * DAY);
  const [items, milestones] = await Promise.all([
    WorkItem.find({ projectId: project._id, archivedAt: null, dueDate: { $gte: from, $lte: to }, ...access }).select("key title type status dueDate assigneeId").lean(),
    Milestone.find({ projectId: project._id, dueDate: { $gte: from, $lte: to } }).select("name dueDate status kind").lean(),
  ]);
  return { from, to, items, milestones };
}

export async function cumulativeFlow(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.view.project", { project });
  if (user.isExternal) throw new HttpError(403, "Not available for external users");
  const days = Math.min(query.days ?? 30, 90);
  const start = new Date(Date.now() - (days - 1) * DAY);
  const history = await WorkItemHistory.find({ projectId: project._id, "changes.field": "status" }).sort({ createdAt: 1 }).lean();

  const series = [];
  for (let d = 0; d < days; d++) {
    const cutoff = new Date(start.getTime() + (d + 1) * DAY);
    const state = new Map<string, string>();
    for (const entry of history) {
      if (entry.createdAt > cutoff) break;
      const change = entry.changes.find((c) => c.field === "status");
      if (change) state.set(entry.workItemId.toString(), change.newValue);
    }
    const counts: Record<string, number> = {};
    for (const status of state.values()) counts[status] = (counts[status] ?? 0) + 1;
    series.push({ date: new Date(start.getTime() + d * DAY).toISOString().slice(0, 10), counts });
  }
  return series;
}

export async function generateStatusReport(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.update", { project });
  const week = weekStart(new Date());
  const lastWeek = new Date(Date.now() - 7 * DAY);
  const nextWeek = new Date(Date.now() + 7 * DAY);

  const [completed, upcoming, overdue, blocked, risks, milestones] = await Promise.all([
    WorkItem.find({ projectId: project._id, completedAt: { $gte: lastWeek } }).select("key title visibility").lean(),
    WorkItem.find({ projectId: project._id, archivedAt: null, status: OPEN, dueDate: { $gte: new Date(), $lte: nextWeek } }).select("key title dueDate visibility").lean(),
    WorkItem.find({ projectId: project._id, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() } }).select("key title dueDate visibility").lean(),
    WorkItem.find({ projectId: project._id, archivedAt: null, status: "blocked" }).select("key title blockedReason visibility").lean(),
    Risk.find({ projectId: project._id, status: "open" }).select("title severity probability mitigation").lean(),
    Milestone.find({ projectId: project._id }).select("name dueDate status").sort({ dueDate: 1 }).lean(),
  ]);
  const snapshot: Record<string, any> = { generatedAt: new Date(), progress: await progressOf(project._id), completed, upcoming, overdue, blocked, risks, milestones };
  if (project.type === "service" && (await can(user, "budget.view", { project }))) {
    const budget = await getProjectBudget(user, projectId);
    snapshot.budget = { hours: budget.hours };
  }

  return StatusReport.findOneAndUpdate(
    { projectId: project._id, weekStart: week },
    { $set: { snapshot, orgId: user.orgId, createdBy: user.id }, $setOnInsert: { summary: "", status: "draft" } },
    { upsert: true, returnDocument: "after" }
  );
}

async function loadReport(user: AuthUser, reportId: string) {
  const report = await StatusReport.findOne({ _id: reportId, orgId: user.orgId });
  if (!report) throw new HttpError(404, "Status report not found");
  const project = await loadVisibleProject(user, report.projectId.toString());
  if (user.isExternal && (report.visibility !== "shared" || report.status !== "published")) throw new HttpError(404, "Status report not found");
  return { report, project };
}

function externalSnapshot(snapshot: any) {
  const shared = (list: any[] = []) => list.filter((i) => i.visibility === "shared");
  return { generatedAt: snapshot.generatedAt, progress: snapshot.progress, completed: shared(snapshot.completed), upcoming: shared(snapshot.upcoming), milestones: snapshot.milestones };
}

export async function updateStatusReport(user: AuthUser, reportId: string, data: any) {
  const { report, project } = await loadReport(user, reportId);
  await authorize(user, "project.update", { project });
  if (data.summary !== undefined) report.summary = data.summary;
  if (data.visibility !== undefined) {
    if (data.visibility === "shared") await authorize(user, "task.share", { project });
    report.visibility = data.visibility;
  }
  if (data.publish) {
    report.status = "published";
    report.publishedAt = new Date();
  }
  await report.save();
  return report;
}

export async function listStatusReports(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.view.project", { project });
  const filter: Record<string, any> = { projectId: project._id };
  if (user.isExternal) Object.assign(filter, { visibility: "shared", status: "published" });
  const reports = await StatusReport.find(filter).sort({ weekStart: -1 }).limit(52).lean();
  return user.isExternal ? reports.map((r) => ({ ...r, snapshot: externalSnapshot(r.snapshot) })) : reports;
}

export async function getStatusReport(user: AuthUser, reportId: string) {
  const { report } = await loadReport(user, reportId);
  const result = report.toObject();
  return user.isExternal ? { ...result, snapshot: externalSnapshot(result.snapshot) } : result;
}

async function auditExport(user: AuthUser, kind: string, rows: number, projectId?: any) {
  await recordAudit({ user, action: "data.exported", entityType: "Export", projectId, metadata: { kind, rows } });
  if (rows > 10000) {
    const security = await RoleBinding.find({ orgId: user.orgId, roleCode: "SEC", status: "active" }).lean();
    await notify({ userIds: security.map((s) => s.userId), orgId: user.orgId, type: "general", title: `Bulk export alert: ${user.email} exported ${rows} ${kind} rows` });
  }
}

export async function exportWorkItems(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const items = await WorkItem.find({ projectId: project._id, archivedAt: null, ...access }).populate("assigneeId", "name").lean();
  const internal = !user.isExternal;
  const headers = ["key", "title", "type", "status", "priority", "assignee", "startDate", "dueDate", "visibility", ...(internal ? ["estimateHours", "storyPoints", "labels"] : [])];
  const rows = items.map((i: any) => [
    i.key,
    i.title,
    i.type,
    i.status,
    i.priority,
    i.assigneeId?.name,
    i.startDate?.toISOString().slice(0, 10),
    i.dueDate?.toISOString().slice(0, 10),
    i.visibility,
    ...(internal ? [i.estimateHours, i.storyPoints, (i.labels ?? []).join(";")] : []),
  ]);
  await auditExport(user, "work_items", rows.length, project._id);
  return toCsv(headers, rows);
}

export async function exportTimeLogs(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  await authorize(user, "time.view.team", { project });
  const filter: Record<string, any> = { projectId: project._id };
  if (query.from || query.to) filter.date = {};
  if (query.from) filter.date.$gte = query.from;
  if (query.to) filter.date.$lte = query.to;
  const logs = await TimeLog.find(filter).populate("userId", "name").populate("workItemId", "key").sort({ date: 1 }).lean();
  const rows = logs.map((l: any) => [l.date.toISOString().slice(0, 10), l.userId?.name, l.workItemId?.key, l.hours, l.billable, l.status, l.description]);
  await auditExport(user, "time_logs", rows.length, project._id);
  return toCsv(["date", "user", "workItem", "hours", "billable", "status", "description"], rows);
}

export async function exportPortfolio(user: AuthUser, query: any) {
  const data = await portfolio(user, query);
  await authorize(user, "report.export");
  const rows = data.projects.map((p) => [p.code, p.name, p.type, p.status, p.health, p.owner, p.dueDate?.toISOString().slice(0, 10), p.progress.percent, p.progress.overdue]);
  await auditExport(user, "portfolio", rows.length);
  return toCsv(["code", "name", "type", "status", "health", "owner", "dueDate", "percentComplete", "overdueItems"], rows);
}

export async function search(user: AuthUser, q: string) {
  const projects = await visibleProjects(user);
  const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const results: Record<string, any[]> = { projects: [], workItems: [], comments: [], files: [] };

  for (const project of projects) {
    if (pattern.test(project.name) || pattern.test(project.code)) results.projects!.push({ _id: project._id, code: project.code, name: project.name });
  }

  for (const project of projects) {
    const access = await workItemFilter(user, project);
    if (access === null) continue;
    const items = await WorkItem.find({ projectId: project._id, archivedAt: null, $and: [access, { $or: [{ title: pattern }, { key: pattern }] }] }).select("key title status type").limit(20).lean();
    results.workItems!.push(...items.map((i) => ({ ...i, projectCode: project.code })));

    const visibleItemIds = await WorkItem.find({ projectId: project._id, ...access }).distinct("_id");
    const internal = await can(user, "comment.internal.view", { project });
    const comments = await Comment.find({ workItemId: { $in: visibleItemIds }, deletedAt: null, content: pattern, ...(internal ? {} : { visibility: "shared" }) })
      .select("content workItemId createdAt")
      .limit(10)
      .lean();
    results.comments!.push(...comments.map((c) => ({ ...c, content: c.content.slice(0, 200), projectCode: project.code })));

    const projectFiles = await can(user, "file.download", { project });
    const files = await Attachment.find({
      projectId: project._id,
      deletedAt: null,
      fileName: pattern,
      $or: [...(projectFiles ? [{ workItemId: null }] : []), { workItemId: { $in: visibleItemIds } }],
      ...(user.isExternal ? { visibility: "shared" } : {}),
    })
      .select("fileName workItemId size")
      .limit(10)
      .lean();
    results.files!.push(...files.map((f) => ({ ...f, projectCode: project.code })));
    if (Object.values(results).reduce((s, list) => s + list.length, 0) > 200) break;
  }
  return results;
}

