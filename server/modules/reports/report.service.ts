import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { AuditEvent } from "../audit/audit-event.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { Comment } from "../comments/comment.model.js";
import { computeFinancials, getProjectBudget, invoiceExport } from "../finance/finance.service.js";
import { Milestone } from "../milestones/milestone.model.js";
import { listMilestones } from "../milestones/milestone.service.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Risk } from "../risks/risk.model.js";
import { authorize, can, fieldAccess, loadVisibleProject, visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Timesheet } from "../timesheets/timesheet.model.js";
import { approvalQueue } from "../timesheets/timesheet.service.js";
import { teamFilter, weekStart } from "../time-logs/time-log.service.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { listUsers } from "../users/user.service.js";
import { WorkItemDependency } from "../work-items/work-item-dependency.model.js";
import { WorkItemHistory } from "../work-items/work-item-history.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { myWork, sanitizeWorkItem } from "../work-items/work-item.service.js";
import { type ExportFormat, buildBrandedExport } from "./export.js";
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
  const soon = Date.now() + 7 * DAY;
  const result: Record<string, any> = {
    myWork: { open: work.length, overdue: work.filter((w: any) => w.overdue).length, dueThisWeek: work.filter((w: any) => w.dueDate && new Date(w.dueDate).getTime() < soon).length },
  };

  const projects = await visibleProjects(user, { status: { $nin: ["archived", "cancelled"] } });
  if (user.isExternal) {
    result.projects = [];
    result.awaitingAcceptance = [];
    for (const project of projects) {
      const access = await workItemFilter(user, project);
      if (access === null) continue;
      result.projects.push({ _id: project._id, code: project.code, name: project.name, status: project.status, progress: await progressOf(project._id, access) });
      const pending = await WorkItem.find({ projectId: project._id, archivedAt: null, status: "submitted_to_client", ...access }).select("key title dueDate").lean();
      result.awaitingAcceptance.push(...pending.map((i) => ({ ...i, projectCode: project.code })));
    }
    return result;
  }

  const logs = await TimeLog.find({ userId: user.id, date: { $gte: weekStart(new Date()) } }).select("hours status billable").lean();
  result.member = {
    dueSoon: work
      .filter((w: any) => w.dueDate && new Date(w.dueDate).getTime() < soon)
      .slice(0, 10)
      .map((w: any) => ({ _id: w._id, key: w.key, title: w.title, status: w.status, dueDate: w.dueDate, project: w.project, overdue: w.overdue })),
    timeThisWeek: { total: logs.reduce((s, l) => s + l.hours, 0), billable: logs.filter((l) => l.billable).reduce((s, l) => s + l.hours, 0), byStatus: sumBy(logs, (l) => l.status, (l) => l.hours) },
  };

  const queue = await approvalQueue(user);
  if (queue.length) result.pendingTimesheetApprovals = queue.length;

  const managed = projects.filter((p) => p.projectManagerId?.toString() === user.id || p.ownerId?.toString() === user.id);
  if (managed.length) {
    result.managedProjects = [];
    for (const project of managed) result.managedProjects.push({ _id: project._id, code: project.code, name: project.name, health: project.health?.status, progress: await progressOf(project._id) });
    const ids = managed.map((p) => p._id);
    const [overdue, blocked] = await Promise.all([
      WorkItem.find({ projectId: { $in: ids }, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() } }).sort({ dueDate: 1 }).limit(10).select("key title status dueDate assigneeId").populate("assigneeId", "name").lean(),
      WorkItem.find({ projectId: { $in: ids }, archivedAt: null, status: "blocked" }).sort({ updatedAt: -1 }).limit(10).select("key title blockedReason assigneeId").populate("assigneeId", "name").lean(),
    ]);
    result.overdueItems = overdue;
    result.blockedItems = blocked;
  }

  if (await can(user, "report.view.portfolio")) {
    result.portfolio = {
      total: projects.length,
      byStatus: countBy(projects, (p) => p.status),
      byHealth: countBy(projects, (p) => p.health?.status ?? "on_track"),
      byType: countBy(projects, (p) => p.type),
    };
    result.atRiskProjects = projects
      .filter((p) => ["at_risk", "off_track"].includes(p.health?.status ?? ""))
      .map((p) => ({ _id: p._id, code: p.code, name: p.name, health: p.health?.status, reason: p.health?.reason, dueDate: p.dueDate }));
    const projectIds = projects.map((p) => p._id);
    const [totalTasks, overdueTasks, unassignedTasks, ongoingProjects] = await Promise.all([
      WorkItem.countDocuments({ projectId: { $in: projectIds }, archivedAt: null, status: OPEN }),
      WorkItem.countDocuments({ projectId: { $in: projectIds }, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() } }),
      WorkItem.countDocuments({ projectId: { $in: projectIds }, archivedAt: null, status: OPEN, assigneeId: null }),
      projects.filter((p) => ["active", "in_progress", "planned"].includes(p.status ?? "")).length,
    ]);
    result.orgStats = { totalTasks, overdueTasks, unassignedTasks, ongoingProjects, totalProjects: projects.length };
  }

  const financial = await can(user, "report.view.financial");
  const alerts = [];
  for (const p of projects) {
    if (p.type !== "service" || !(p.serviceDetails?.alertsSent?.length ?? 0)) continue;
    if (financial || (managed.includes(p) && (await can(user, "budget.view", { project: p })))) alerts.push({ _id: p._id, code: p.code, highestThreshold: Math.max(...(p.serviceDetails!.alertsSent as number[])) });
  }
  if (financial || managed.length) result.budgetAlerts = alerts;

  const showMargin = await can(user, "margin.view");
  if (financial || showMargin) {
    const service = projects.filter((p) => p.type === "service").slice(0, 100);
    const burn = [];
    const totals: Record<string, { currency: string; revenue: number; cost: number; margin: number }> = {};
    for (const project of service) {
      const f = await computeFinancials(project);
      const access = await fieldAccess(user, project);
      burn.push({ _id: project._id, code: project.code, name: project.name, currency: f.currency, hoursBurnPercent: f.hours.burnPercent, moneyBurnPercent: access.budgetMoney ? f.money.burnPercent : undefined, forecastExhaustionDate: f.forecastExhaustionDate });
      if (showMargin && access.margin) {
        const t = (totals[f.currency] ??= { currency: f.currency, revenue: 0, cost: 0, margin: 0 });
        t.revenue += Number(f.margin.revenue);
        t.cost += Number(f.margin.cost);
        t.margin += Number(f.margin.margin);
      }
    }
    if (financial) result.budgetBurn = burn.sort((a, b) => (b.hoursBurnPercent ?? 0) - (a.hoursBurnPercent ?? 0));
    if (showMargin) result.financialTotals = Object.values(totals).map((t) => ({ ...t, marginPercent: t.revenue ? Math.round((t.margin / t.revenue) * 1000) / 10 : null }));
  }

  if (financial) {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const ready = await TimeLog.find({ projectId: { $in: projects.filter((p) => p.type === "service").map((p) => p._id) }, status: "approved", billable: true, date: { $gte: monthStart } }).select("hours").lean();
    result.invoiceReadyHours = Math.round(ready.reduce((s, l) => s + l.hours, 0) * 100) / 100;
    result.billingMilestonesReady = await Milestone.countDocuments({ orgId: user.orgId, billingStatus: "ready_for_invoice" });
  }

  if (await can(user, "time.unlock")) {
    const unlocked = await Timesheet.find({ orgId: user.orgId, "history.action": "unlocked" }).select("history").lean();
    result.pendingTimesheetUnlocks = unlocked.filter((t) => t.history.at(-1)?.action === "unlocked").length;
  }
  return result;
}

function sumBy<T>(items: T[], key: (item: T) => string, value: (item: T) => number) {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + value(item);
  return out;
}

function countBy<T>(items: T[], key: (item: T) => string) {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}

export async function portfolio(user: AuthUser, query: any) {
  await authorize(user, "report.view.portfolio", query.workspaceId ? { workspaceId: query.workspaceId } : query.clientId ? { clientId: query.clientId } : {});
  const filter: Record<string, any> = { status: query.status ?? { $ne: "archived" } };
  if (query.workspaceId) filter.workspaceId = query.workspaceId;
  if (query.clientId) filter.clientId = query.clientId;
  if (query.type) filter.type = query.type;
  if (query.health) filter["health.status"] = query.health === "on_track" ? { $in: ["on_track", null] } : query.health;
  if (query.ownerId) filter.ownerId = query.ownerId;
  if (query.projectManagerId) filter.projectManagerId = query.projectManagerId;
  const projects = await visibleProjects(user, filter);
  const owners = new Map((await User.find({ _id: { $in: projects.flatMap((p) => [p.ownerId, p.projectManagerId]) } }).select("name").lean()).map((u) => [u._id.toString(), u.name]));

  const rows: any[] = [];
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
      projectManager: owners.get(project.projectManagerId?.toString() ?? ""),
      dueDate: project.dueDate,
      progress: await progressOf(project._id),
      milestones: { total: milestones.length, completed: milestones.filter((m) => m.status === "completed").length, late: milestones.filter((m) => m.status !== "completed" && m.dueDate && m.dueDate < new Date()).length },
    });
  }
  const groupBy: "type" | "status" | "health" = query.groupBy ?? "status";
  const groups = Object.entries(countBy(rows, (r) => r[groupBy])).map(([key, count]) => {
    const members = rows.filter((r) => r[groupBy] === key);
    return {
      key,
      count,
      percentComplete: Math.round(members.reduce((s, r) => s + r.progress.percent, 0) / count),
      overdueItems: members.reduce((s, r) => s + r.progress.overdue, 0),
      lateMilestones: members.reduce((s, r) => s + r.milestones.late, 0),
    };
  });
  return {
    summary: { total: rows.length, byType: countBy(rows, (r) => r.type), byStatus: countBy(rows, (r) => r.status), byHealth: countBy(rows, (r) => r.health) },
    groupBy,
    groups,
    projects: rows,
  };
}

export async function projectSummary(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  if (!user.isExternal) await authorize(user, "report.view.project", { project });
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const statusCounts = await WorkItem.aggregate([{ $match: WorkItem.where({ projectId: project._id, archivedAt: null, ...access }).cast(WorkItem) }, { $group: { _id: "$status", count: { $sum: 1 } } }]);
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

async function auditExport(user: AuthUser, kind: string, rows: number, format: ExportFormat, projectId?: any) {
  await recordAudit({ user, action: "data.exported", entityType: "Export", projectId, metadata: { kind, rows, format } });
  if (rows > 10000) {
    const security = await RoleBinding.find({ orgId: user.orgId, roleCode: "SEC", status: "active" }).lean();
    await notify({ userIds: security.map((s) => s.userId), orgId: user.orgId, type: "general", title: `Bulk export alert: ${user.email} exported ${rows} ${kind} rows` });
  }
}

const day = (d?: Date | null) => d?.toISOString().slice(0, 10);

export async function exportWorkItems(user: AuthUser, projectId: string, format: ExportFormat) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  const access = (await workItemFilter(user, project)) ?? { _id: null };
  const items = await WorkItem.find({ projectId: project._id, archivedAt: null, ...access }).populate("assigneeId", "name").lean();
  const internal = !user.isExternal;
  const org = internal ? await Organization.findById(user.orgId).select("customFields").lean() : null;
  const fields = (org?.customFields ?? []).filter((f) => f.entity === "work_item" && (f.projectType === "both" || f.projectType === project.type));
  const headers = ["key", "title", "type", "status", "priority", "assignee", "startDate", "dueDate", "visibility", ...(internal ? ["estimateHours", "storyPoints", "labels", ...fields.map((f) => f.label)] : [])];
  const rows = items.map((i: any) => [
    i.key,
    i.title,
    i.type,
    i.status,
    i.priority,
    i.assigneeId?.name,
    day(i.startDate),
    day(i.dueDate),
    i.visibility,
    ...(internal ? [i.estimateHours, i.storyPoints, (i.labels ?? []).join(";"), ...fields.map((f) => i.customFields?.[f.key])] : []),
  ]);
  await auditExport(user, "work_items", rows.length, format, project._id);
  return buildBrandedExport(user.orgId, format, `${project.code} work items`, headers, rows);
}

export async function exportTimeLogs(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  const filter: Record<string, any> = { projectId: project._id, ...(await teamFilter(user, project)) };
  if (query.from || query.to) filter.date = {};
  if (query.from) filter.date.$gte = query.from;
  if (query.to) filter.date.$lte = query.to;
  const logs = await TimeLog.find(filter).populate("userId", "name").populate("workItemId", "key").sort({ date: 1 }).lean();
  const rows = logs.map((l: any) => [day(l.date), l.userId?.name, l.workItemId?.key, l.hours, l.billable, l.status, l.description]);
  await auditExport(user, "time_logs", rows.length, query.format, project._id);
  return buildBrandedExport(user.orgId, query.format, `${project.code} time logs`, ["date", "user", "workItem", "hours", "billable", "status", "description"], rows);
}

export async function exportAllTimeLogs(user: AuthUser, query: any) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const projects = await visibleProjects(user);
  const scopes: Record<string, any>[] = [{ userId: user.id }];
  for (const project of projects) {
    if (!(await can(user, "report.export", { project })) || !(await can(user, "time.view.team", { project }))) continue;
    scopes.push({ projectId: project._id, ...(await teamFilter(user, project)) });
  }
  const filter: Record<string, any> = { orgId: user.orgId, $or: scopes };
  if (query.from || query.to) filter.date = {};
  if (query.from) filter.date.$gte = query.from;
  if (query.to) filter.date.$lte = query.to;
  const logs = await TimeLog.find(filter).populate("userId", "name email").populate("workItemId", "key title").populate("projectId", "code name").sort({ date: 1 }).limit(50000).lean();
  const rows = logs.map((l: any) => [day(l.date), l.userId?.name, l.userId?.email, l.projectId?.code, l.projectId?.name, l.workItemId?.key, l.workItemId?.title, l.hours, l.billable, l.status, l.description]);
  await auditExport(user, "time_logs_all", rows.length, query.format);
  return buildBrandedExport(user.orgId, query.format, "Time logs", ["date", "person", "email", "projectCode", "project", "workItem", "task", "hours", "billable", "status", "description"], rows);
}

export async function exportPortfolio(user: AuthUser, query: any) {
  const data = await portfolio(user, query);
  await authorize(user, "report.export");
  const rows = data.projects.map((p) => [p.code, p.name, p.type, p.status, p.health, p.owner, p.projectManager, day(p.dueDate), p.progress.percent, p.progress.overdue]);
  await auditExport(user, "portfolio", rows.length, query.format);
  return buildBrandedExport(user.orgId, query.format, "Portfolio", ["code", "name", "type", "status", "health", "owner", "projectManager", "dueDate", "percentComplete", "overdueItems"], rows);
}

export async function exportMyWork(user: AuthUser, format: ExportFormat) {
  const items = await myWork(user, {});
  const rows = items.map((i: any) => [i.key, i.title, i.project, i.type, i.status, i.priority, day(i.dueDate), i.overdue]);
  await auditExport(user, "my_work", rows.length, format);
  return buildBrandedExport(user.orgId, format, "My work", ["key", "title", "project", "type", "status", "priority", "dueDate", "overdue"], rows);
}

export async function exportUsers(user: AuthUser, query: any) {
  const { items } = await listUsers(user, { ...query, page: 1, limit: 10000 });
  const showPhone = await can(user, "user.update");
  const headers = ["name", "email", "designation", "department", "status", "external", ...(showPhone ? ["phone"] : []), "lastLoginAt"];
  const rows = items.map((u: any) => [u.name, u.email, u.designation, u.department, u.status, u.isExternal, ...(showPhone ? [u.phone] : []), day(u.lastLoginAt)]);
  await auditExport(user, "users", rows.length, query.format);
  return buildBrandedExport(user.orgId, query.format, "Users", headers, rows);
}

export async function exportMilestones(user: AuthUser, projectId: string, format: ExportFormat) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  const milestones = await listMilestones(user, projectId);
  const billing = !user.isExternal;
  const money = billing && (await fieldAccess(user, project)).budgetMoney;
  const headers = ["name", "kind", "status", "startDate", "dueDate", "completion", "itemCount", ...(billing ? ["billingMilestone", "billingStatus"] : []), ...(money ? ["billingAmount"] : [])];
  const rows = milestones.map((m: any) => [
    m.name,
    m.kind,
    m.status,
    day(m.startDate),
    day(m.dueDate),
    m.completion,
    m.itemCount,
    ...(billing ? [m.isBillingMilestone, m.billingStatus] : []),
    ...(money ? [m.billingAmount] : []),
  ]);
  await auditExport(user, "milestones", rows.length, format, project._id);
  return buildBrandedExport(user.orgId, format, `${project.code} milestones`, headers, rows);
}

function flatten(value: any, section: string, rows: any[][]) {
  for (const [key, val] of Object.entries(value ?? {})) {
    if (val && typeof val === "object" && !(val instanceof Date)) flatten(val, key, rows);
    else rows.push([section, key, val]);
  }
  return rows;
}

export async function exportFinancials(user: AuthUser, projectId: string, format: ExportFormat) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "report.export", { project });
  const rows = flatten(await getProjectBudget(user, projectId), "summary", []);
  await auditExport(user, "financial_summary", rows.length, format, project._id);
  return buildBrandedExport(user.orgId, format, `${project.code} financial summary`, ["section", "metric", "value"], rows);
}

export async function exportInvoice(user: AuthUser, query: any) {
  const data: any = await invoiceExport(user, { ...query, format: "json" });
  const headers = ["client", "projectCode", "sowId", "date", "person", "designation", "workItem", "description", "hours", "rate", "amount", "currency"];
  const rows = data.rows.map((r: any) => headers.map((h) => r[h]));
  await auditExport(user, "invoice", rows.length, query.format);
  return buildBrandedExport(user.orgId, query.format, `Invoice hours · ${data.client}`, headers, rows);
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
      isLatest: { $ne: false },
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


const clip = (value: any) => (typeof value === "string" && value.length > 200 ? `${value.slice(0, 200)}…` : value);

export async function projectActivity(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.view", { project });
  const access = await workItemFilter(user, project);
  if (access === null) throw new HttpError(404, "Project not found");
  const ids = await WorkItem.find({ projectId: project._id, ...access }).distinct("_id");
  const canInternal = await can(user, "comment.internal.view", { project });
  const take = query.page * query.limit;
  const historyFilter = { projectId: project._id, workItemId: { $in: ids } };
  const commentFilter: Record<string, any> = { projectId: project._id, workItemId: { $in: ids }, deletedAt: null, ...(canInternal ? {} : { visibility: "shared" }) };
  const auditFilter = user.isExternal || Object.keys(access).length ? null : { orgId: user.orgId, projectId: project._id, action: { $nin: ["file.downloaded", "data.exported"] } };

  const [history, comments, events, counts] = await Promise.all([
    user.isExternal ? [] : WorkItemHistory.find(historyFilter).sort({ createdAt: -1 }).limit(take).populate("actorId", "name").lean(),
    Comment.find(commentFilter).sort({ createdAt: -1 }).limit(take).populate("authorId", "name").lean(),
    auditFilter ? AuditEvent.find(auditFilter).sort({ timestamp: -1 }).limit(take).populate("actorId", "name").lean() : [],
    Promise.all([user.isExternal ? 0 : WorkItemHistory.countDocuments(historyFilter), Comment.countDocuments(commentFilter), auditFilter ? AuditEvent.countDocuments(auditFilter) : 0]),
  ]);

  const merged = [
    ...history.map((h: any) => ({ _id: h._id, kind: "change", at: h.createdAt, actor: h.actorId, workItemId: h.workItemId, action: h.action, changes: h.changes.map((c: any) => ({ field: c.field, oldValue: clip(c.oldValue), newValue: clip(c.newValue) })) })),
    ...comments.map((c: any) => ({ _id: c._id, kind: "comment", at: c.createdAt, actor: c.authorId, workItemId: c.workItemId, content: clip(c.content), visibility: c.visibility })),
    ...events.map((e: any) => ({ _id: e._id, kind: "event", at: e.timestamp, actor: e.actorId, action: e.action, entityType: e.entityType, entityId: e.entityId })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice((query.page - 1) * query.limit, take);

  const items = new Map((await WorkItem.find({ _id: { $in: merged.map((m: any) => m.workItemId).filter(Boolean) } }).select("key title").lean()).map((i) => [i._id.toString(), i]));
  return {
    items: merged.map((m: any) => (m.workItemId ? { ...m, workItem: items.get(m.workItemId.toString()) } : m)),
    total: counts.reduce((s, c) => s + c, 0),
    page: query.page,
    limit: query.limit,
  };
}

export async function branding(user: AuthUser) {
  const [org, client] = await Promise.all([
    Organization.findById(user.orgId).select("name logoUrl").lean(),
    user.isExternal && user.clientId ? Client.findOne({ _id: user.clientId, orgId: user.orgId }).select("name").lean() : null,
  ]);
  return { organization: org ? { name: org.name, logoUrl: org.logoUrl } : null, client: client ? { name: client.name } : null };
}
