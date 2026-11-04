import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { checkBudgetAlerts } from "../finance/finance.service.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, can, visibleProjects } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { getOrCreateTimesheet } from "../time-logs/time-log.service.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { Timesheet } from "./timesheet.model.js";

async function refreshStatus(timesheetId: any) {
  const logs = await TimeLog.find({ timesheetId }).select("status").lean();
  const statuses = logs.map((l) => l.status);
  let status: string;
  if (statuses.length === 0 || statuses.every((s) => s === "draft")) status = "draft";
  else if (statuses.some((s) => s === "rejected")) status = "rejected";
  else if (statuses.every((s) => s === "approved")) status = "approved";
  else if (statuses.some((s) => s === "approved")) status = "partially_approved";
  else status = "submitted";
  await Timesheet.updateOne({ _id: timesheetId }, { status });
  return status;
}

export async function getMyTimesheet(user: AuthUser, date: Date) {
  const timesheet = await getOrCreateTimesheet(user, date);
  const logs = await TimeLog.find({ timesheetId: timesheet!._id }).populate("workItemId", "key title").populate("projectId", "code name").sort({ date: 1 }).lean();
  const totalHours = logs.reduce((sum, l) => sum + l.hours, 0);
  return { ...timesheet!.toObject(), logs, totalHours };
}

export async function listMyTimesheets(user: AuthUser) {
  return Timesheet.find({ userId: user.id }).sort({ weekStart: -1 }).limit(52).lean();
}

async function loadTimesheet(user: AuthUser, timesheetId: string) {
  const timesheet = await Timesheet.findOne({ _id: timesheetId, orgId: user.orgId });
  if (!timesheet) throw new HttpError(404, "Timesheet not found");
  return timesheet;
}

export async function getTimesheet(user: AuthUser, timesheetId: string) {
  const timesheet = await loadTimesheet(user, timesheetId);
  const logs = await TimeLog.find({ timesheetId: timesheet._id }).populate("workItemId", "key title").populate("projectId", "code name").lean();
  if (timesheet.userId.toString() !== user.id) {
    const visible = [];
    for (const log of logs) {
      const project = await Project.findById((log.projectId as any)._id).lean();
      if (project && (await can(user, "time.view.team", { project, subjectUserId: timesheet.userId.toString() }))) visible.push(log);
    }
    if (visible.length === 0) throw new HttpError(404, "Timesheet not found");
    return { ...timesheet.toObject(), logs: visible };
  }
  return { ...timesheet.toObject(), logs };
}

async function approversFor(project: any, ownerId: string) {
  const bindings = await RoleBinding.find({
    status: "active",
    $or: [
      { scopeType: "project", scopeId: project._id, roleCode: { $in: ["PM", "TL"] } },
      { scopeType: "workspace", scopeId: project.workspaceId, roleCode: "PG" },
    ],
  }).lean();
  return bindings.map((b) => b.userId).filter((id) => id.toString() !== ownerId);
}

export async function submitTimesheet(user: AuthUser, timesheetId: string) {
  const timesheet = await loadTimesheet(user, timesheetId);
  if (timesheet.userId.toString() !== user.id) throw new HttpError(403, "You can only submit your own timesheet");
  if (!["draft", "rejected"].includes(timesheet.status)) throw new HttpError(422, "Timesheet is already submitted");

  const logs = await TimeLog.find({ timesheetId: timesheet._id, status: { $in: ["draft", "rejected"] } }).lean();
  if (logs.length === 0) throw new HttpError(422, "Timesheet has no time to submit");

  await TimeLog.updateMany({ _id: { $in: logs.map((l) => l._id) } }, { status: "submitted", $unset: { rejectionReason: 1 } });
  timesheet.submittedAt = new Date();
  timesheet.history.push({ action: "submitted", actorId: user.id as any, timeLogIds: logs.map((l) => l._id) as any, at: new Date() });
  await timesheet.save();
  await refreshStatus(timesheet._id);

  const projectIds = [...new Set(logs.map((l) => l.projectId.toString()))];
  for (const project of await Project.find({ _id: { $in: projectIds } }).lean()) {
    await notify({
      userIds: await approversFor(project, user.id),
      orgId: user.orgId,
      type: "timesheet_submitted",
      title: `${user.name} submitted time for ${project.code}`,
      entityType: "Timesheet",
      entityId: timesheet._id,
      projectId: project._id,
    });
    if (project.type === "service") await checkBudgetAlerts(project._id);
  }
  return getTimesheet(user, timesheetId);
}

async function approvableLogs(user: AuthUser, timesheet: any, logIds?: string[]) {
  const filter: Record<string, any> = { timesheetId: timesheet._id, status: "submitted" };
  if (logIds?.length) filter._id = { $in: logIds };
  const logs = await TimeLog.find(filter).lean();
  if (logs.length === 0) throw new HttpError(422, "No submitted time to review");
  const owner = await User.findById(timesheet.userId).lean();

  for (const log of logs) {
    const project = await Project.findById(log.projectId).lean();
    await authorize(user, "time.approve", {
      project,
      submittedBy: timesheet.userId.toString(),
      subjectUserId: timesheet.userId.toString(),
      targetUser: owner,
    });
  }
  return logs;
}

export async function approveTimesheet(user: AuthUser, timesheetId: string, logIds?: string[]) {
  const timesheet = await loadTimesheet(user, timesheetId);
  if (timesheet.userId.toString() === user.id) throw new HttpError(403, "You cannot approve your own timesheet");
  const logs = await approvableLogs(user, timesheet, logIds);

  const result = await TimeLog.updateMany(
    { _id: { $in: logs.map((l) => l._id) }, status: "submitted" },
    { status: "approved", approvedBy: user.id, approvedAt: new Date() }
  );
  timesheet.history.push({ action: "approved", actorId: user.id as any, timeLogIds: logs.map((l) => l._id) as any, at: new Date() });
  await timesheet.save();
  const status = await refreshStatus(timesheet._id);

  await recordAudit({ user, action: "timesheet.approved", entityType: "Timesheet", entityId: timesheet._id, metadata: { logs: result.modifiedCount, status } });
  await notify({ userIds: [timesheet.userId], orgId: user.orgId, type: "timesheet_approved", title: `Your timesheet for week of ${timesheet.weekStart.toISOString().slice(0, 10)} was approved`, entityType: "Timesheet", entityId: timesheet._id });
  for (const projectId of new Set(logs.map((l) => l.projectId.toString()))) await checkBudgetAlerts(projectId);
  return getTimesheet(user, timesheetId);
}

export async function rejectTimesheet(user: AuthUser, timesheetId: string, reason: string, logIds?: string[]) {
  const timesheet = await loadTimesheet(user, timesheetId);
  if (timesheet.userId.toString() === user.id) throw new HttpError(403, "You cannot review your own timesheet");
  const logs = await approvableLogs(user, timesheet, logIds);

  await TimeLog.updateMany({ _id: { $in: logs.map((l) => l._id) }, status: "submitted" }, { status: "rejected", rejectionReason: reason });
  timesheet.history.push({ action: "rejected", actorId: user.id as any, reason, timeLogIds: logs.map((l) => l._id) as any, at: new Date() });
  await timesheet.save();
  await refreshStatus(timesheet._id);

  await recordAudit({ user, action: "timesheet.rejected", entityType: "Timesheet", entityId: timesheet._id, metadata: { reason, logs: logs.length } });
  await notify({ userIds: [timesheet.userId], orgId: user.orgId, type: "timesheet_rejected", title: `Your timesheet was rejected: ${reason}`, entityType: "Timesheet", entityId: timesheet._id });
  return getTimesheet(user, timesheetId);
}

export async function unlockTimesheet(user: AuthUser, timesheetId: string, reason: string) {
  await authorize(user, "time.unlock");
  const timesheet = await loadTimesheet(user, timesheetId);
  const logs = await TimeLog.find({ timesheetId: timesheet._id, status: { $in: ["approved", "submitted"] } }).lean();
  if (logs.length === 0) throw new HttpError(422, "Nothing to unlock");

  await TimeLog.updateMany({ _id: { $in: logs.map((l) => l._id) } }, { status: "draft", $unset: { approvedBy: 1, approvedAt: 1 } });
  timesheet.history.push({ action: "unlocked", actorId: user.id as any, reason, timeLogIds: logs.map((l) => l._id) as any, at: new Date() });
  await timesheet.save();
  await refreshStatus(timesheet._id);

  await recordAudit({ user, action: "timesheet.unlocked", entityType: "Timesheet", entityId: timesheet._id, metadata: { reason, logs: logs.length, sensitive: true } });
  await notify({ userIds: [timesheet.userId], orgId: user.orgId, type: "general", title: `Your timesheet was unlocked for correction: ${reason}`, entityType: "Timesheet", entityId: timesheet._id });
  return getTimesheet(user, timesheetId);
}

export async function approvalQueue(user: AuthUser) {
  const projects = await visibleProjects(user);
  const logs = await TimeLog.find({ projectId: { $in: projects.map((p) => p._id) }, status: "submitted", userId: { $ne: user.id } }).lean();
  const owners = new Map((await User.find({ _id: { $in: logs.map((l) => l.userId) } }).lean()).map((u) => [u._id.toString(), u]));
  const queue: Record<string, any> = {};

  for (const log of logs) {
    const project = projects.find((p) => p._id.toString() === log.projectId.toString());
    const owner = owners.get(log.userId.toString());
    const allowed = await can(user, "time.approve", { project, submittedBy: log.userId.toString(), subjectUserId: log.userId.toString(), targetUser: owner });
    if (!allowed) continue;
    const key = log.timesheetId!.toString();
    queue[key] ??= { timesheetId: key, user: { _id: owner?._id, name: owner?.name }, hours: 0, projects: new Set<string>(), logIds: [] };
    queue[key].hours += log.hours;
    queue[key].projects.add(project!.code);
    queue[key].logIds.push(log._id);
  }
  return Object.values(queue).map((q: any) => ({ ...q, projects: [...q.projects] }));
}

export async function unlockableTimesheets(user: AuthUser) {
  await authorize(user, "time.unlock");
  const timesheets = await Timesheet.find({ orgId: user.orgId, status: { $in: ["submitted", "partially_approved", "approved"] } }).sort({ weekStart: -1 }).limit(200).lean();
  const owners = new Map((await User.find({ _id: { $in: timesheets.map((t) => t.userId) } }).select("name").lean()).map((u) => [u._id.toString(), u]));
  const logs = await TimeLog.find({ timesheetId: { $in: timesheets.map((t) => t._id) }, status: { $in: ["approved", "submitted"] } }).populate("projectId", "code").lean();
  return timesheets.map((t) => {
    const own = logs.filter((l) => l.timesheetId?.toString() === t._id.toString());
    const owner = owners.get(t.userId.toString());
    return {
      timesheetId: t._id,
      user: { _id: t.userId, name: owner?.name },
      status: t.status,
      weekStart: t.weekStart,
      weekEnd: t.weekEnd,
      hours: Math.round(own.reduce((sum, l) => sum + l.hours, 0) * 100) / 100,
      projects: [...new Set(own.map((l: any) => l.projectId?.code).filter(Boolean))],
      logIds: own.map((l) => l._id),
    };
  });
}
