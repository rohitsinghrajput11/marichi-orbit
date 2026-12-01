import { Types } from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { authorize, loadVisibleProject, matchingGrants } from "../roles/authorization.service.js";
import { Team } from "../teams/team.model.js";
import { Timesheet } from "../timesheets/timesheet.model.js";
import { loadWorkItem } from "../work-items/work-item.service.js";
import { TimeLog } from "./time-log.model.js";
import { Timer } from "./timer.model.js";

const DAY = 24 * 60 * 60 * 1000;

export function weekStart(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * DAY);
}

export async function refreshStatus(timesheetId: any) {
  if (!timesheetId) return null;
  const logs = await TimeLog.find({ timesheetId }).select("status").lean();
  const statuses = logs.map((l) => l.status);
  let status: string;
  if (statuses.length === 0 || statuses.every((s) => s === "draft")) status = "draft";
  else if (statuses.some((s) => s === "rejected")) status = "rejected";
  else if (statuses.some((s) => s === "draft")) status = "draft";
  else if (statuses.every((s) => s === "approved")) status = "approved";
  else if (statuses.some((s) => s === "approved")) status = "partially_approved";
  else status = "submitted";
  await Timesheet.updateOne({ _id: timesheetId }, { status });
  return status;
}

export async function getOrCreateTimesheet(user: AuthUser, date: Date) {
  const start = weekStart(date);
  return Timesheet.findOneAndUpdate(
    { userId: user.id, weekStart: start },
    { $setOnInsert: { orgId: user.orgId, weekEnd: new Date(start.getTime() + 6 * DAY), status: "draft" } },
    { upsert: true, returnDocument: "after" }
  );
}

async function assertDailyLimit(userId: string, date: Date, hours: number, excludeId?: string) {
  const dayStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const filter: Record<string, any> = { userId, date: { $gte: dayStart, $lt: new Date(dayStart.getTime() + DAY) } };
  if (excludeId) filter._id = { $ne: excludeId };
  const logs = await TimeLog.find(filter).select("hours").lean();
  const total = logs.reduce((sum, l) => sum + l.hours, 0) + hours;
  if (total > 24) throw new HttpError(422, "Total logged time for a day cannot exceed 24 hours");
}

function assertDate(date: Date) {
  if (date.getTime() > Date.now() + DAY) throw new HttpError(422, "Time cannot be logged for future dates");
}

export async function createTimeLog(user: AuthUser, data: any) {
  const { workItem, project } = await loadWorkItem(user, data.workItemId);
  await authorize(user, "time.log.own", { project, workItem });
  const date = new Date(data.date);
  assertDate(date);
  if (project.startDate && date < new Date(project.startDate.getTime() - DAY)) throw new HttpError(422, "Date is before the project start date");
  await assertDailyLimit(user.id, date, data.hours);

  const timesheet = await getOrCreateTimesheet(user, date);
  if (!["draft", "rejected"].includes(timesheet!.status)) {
    throw new HttpError(422, "The timesheet for this week is submitted or approved and locked");
  }

  const log = await TimeLog.create({
    userId: user.id,
    orgId: user.orgId,
    projectId: project._id,
    workItemId: workItem._id,
    timesheetId: timesheet!._id,
    hours: data.hours,
    date,
    billable: project.type === "service" ? data.billable ?? workItem.billable ?? false : false,
    description: data.description,
  });
  await refreshStatus(timesheet!._id);
  return log;
}

async function loadOwnEditable(user: AuthUser, timeLogId: string) {
  const log = await TimeLog.findOne({ _id: timeLogId, userId: user.id });
  if (!log) throw new HttpError(404, "Time log not found");
  if (!["draft", "rejected"].includes(log.status)) throw new HttpError(422, "Submitted or approved time is locked");
  return log;
}

export async function updateTimeLog(user: AuthUser, timeLogId: string, data: any) {
  const log = await loadOwnEditable(user, timeLogId);
  const { workItem, project } = await loadWorkItem(user, log.workItemId.toString());
  await authorize(user, "time.log.own", { project, workItem });

  const date = data.date ? new Date(data.date) : log.date;
  assertDate(date);
  await assertDailyLimit(user.id, date, data.hours ?? log.hours, timeLogId);

  const previousTimesheet = log.timesheetId;
  if (data.date) {
    const timesheet = await getOrCreateTimesheet(user, date);
    if (!["draft", "rejected"].includes(timesheet!.status)) throw new HttpError(422, "The target week is locked");
    log.timesheetId = timesheet!._id;
    log.date = date;
  }
  if (data.hours !== undefined) log.hours = data.hours;
  if (data.description !== undefined) log.description = data.description;
  if (data.billable !== undefined && project.type === "service") log.billable = data.billable;
  log.status = "draft";
  log.rejectionReason = undefined as any;
  await log.save();
  await refreshStatus(log.timesheetId);
  if (previousTimesheet?.toString() !== log.timesheetId?.toString()) await refreshStatus(previousTimesheet);
  return log;
}

export async function deleteTimeLog(user: AuthUser, timeLogId: string) {
  const log = await loadOwnEditable(user, timeLogId);
  await log.deleteOne();
  await refreshStatus(log.timesheetId);
}

export async function listMyTimeLogs(user: AuthUser, query: any) {
  const filter: Record<string, any> = { userId: user.id };
  if (query.from || query.to) filter.date = {};
  if (query.from) filter.date.$gte = query.from;
  if (query.to) filter.date.$lte = query.to;
  if (query.projectId) filter.projectId = query.projectId;
  if (query.workItemId) filter.workItemId = query.workItemId;
  return TimeLog.find(filter).populate("workItemId", "key title").sort({ date: -1 }).limit(1000).lean();
}

export async function teamFilter(user: AuthUser, project: any): Promise<Record<string, any>> {
  await authorize(user, "time.view.team", { project });
  const grants = await matchingGrants(user, "time.view.team", { project });
  if (grants.some((g) => !g.conditions.includes("team_scope"))) return {};
  const teams = await Team.find({ orgId: user.orgId, leadId: user.id }).lean();
  const ids = [...new Set([user.id, ...teams.flatMap((t) => t.memberIds.map(String))])];
  return { userId: { $in: ids.map((id) => new Types.ObjectId(id)) } };
}

export async function listProjectTimeLogs(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  const filter: Record<string, any> = { projectId: project._id, ...(await teamFilter(user, project)) };
  if (query.status) filter.status = query.status;
  if (query.userId) filter.$and = [{ userId: query.userId }];
  if (query.from || query.to) filter.date = {};
  if (query.from) filter.date.$gte = query.from;
  if (query.to) filter.date.$lte = query.to;
  return TimeLog.find(filter).populate("userId", "name").populate("workItemId", "key title").sort({ date: -1 }).limit(2000).lean();
}

export async function projectTimeSummary(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  const match = { projectId: project._id, ...(await teamFilter(user, project)) };
  const byUser = await TimeLog.aggregate([
    { $match: match },
    {
      $group: {
        _id: { userId: "$userId", status: "$status", billable: "$billable" },
        hours: { $sum: "$hours" },
      },
    },
  ]);
  const summary: Record<string, any> = {};
  let totals = { approved: 0, submitted: 0, draft: 0, rejected: 0, billableApproved: 0 };
  for (const row of byUser) {
    const key = row._id.userId.toString();
    summary[key] ??= { userId: key, approved: 0, submitted: 0, draft: 0, rejected: 0, billableApproved: 0 };
    summary[key][row._id.status] += row.hours;
    (totals as any)[row._id.status] += row.hours;
    if (row._id.billable && row._id.status === "approved") {
      summary[key].billableApproved += row.hours;
      totals.billableApproved += row.hours;
    }
  }
  return { totals, byUser: Object.values(summary) };
}

export async function mySummary(user: AuthUser, query: any) {
  const match: Record<string, any> = { userId: new Types.ObjectId(user.id) };
  if (query.from || query.to) match.date = {};
  if (query.from) match.date.$gte = query.from;
  if (query.to) match.date.$lte = query.to;
  return TimeLog.aggregate([{ $match: match }, { $group: { _id: { projectId: "$projectId", status: "$status" }, hours: { $sum: "$hours" } } }]);
}

export async function startTimer(user: AuthUser, workItemId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "time.log.own", { project, workItem });
  if (await Timer.exists({ userId: user.id })) throw new HttpError(409, "A timer is already running");
  return Timer.create({ userId: user.id, workItemId: workItem._id });
}

export async function stopTimer(user: AuthUser, description?: string) {
  const timer = await Timer.findOne({ userId: user.id });
  if (!timer) throw new HttpError(404, "No timer is running");
  const hours = Math.max(0.25, Math.round(((Date.now() - timer.startedAt.getTime()) / 3600000) * 4) / 4);
  const date = new Date(Date.UTC(timer.startedAt.getUTCFullYear(), timer.startedAt.getUTCMonth(), timer.startedAt.getUTCDate()));
  const log = await createTimeLog(user, { workItemId: timer.workItemId.toString(), date, hours: Math.min(hours, 24), description });
  await Timer.deleteOne({ _id: timer._id });
  return log;
}

export async function getTimer(user: AuthUser) {
  return Timer.findOne({ userId: user.id }).populate("workItemId", "key title").lean();
}
