import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { expenseTotals } from "../expenses/expense.service.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { findRate, fromPaise, toPaise } from "../rate-cards/rate-card.service.js";
import { RateCard } from "../rate-cards/rate-card.model.js";
import { toCsv } from "../reports/csv.js";
import { authorize, can, fieldAccess, loadVisibleProject } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const round = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export async function computeFinancials(project: any) {
  const details = project.serviceDetails ?? {};
  const card = details.rateCardId ? await RateCard.findOne({ _id: details.rateCardId, orgId: project.orgId, status: "active" }).lean() : null;
  const logs = await TimeLog.find({ projectId: project._id, status: { $in: ["approved", "submitted"] } }).lean();
  const users = new Map((await User.find({ _id: { $in: logs.map((l) => l.userId) } }).select("designation").lean()).map((u) => [u._id.toString(), u]));

  let approvedHours = 0;
  let pendingHours = 0;
  let billableApprovedHours = 0;
  let billedPaise = 0;
  let valuePaise = 0;
  let costPaise = 0;
  let missingRates = 0;
  let recentHours = 0;
  const since = Date.now() - 4 * WEEK;

  for (const log of logs) {
    const rate = findRate(card, log.userId.toString(), users.get(log.userId.toString())?.designation, log.date);
    if (!rate) missingRates += 1;
    const bill = rate ? toPaise(rate.billRate) : 0;
    const cost = rate ? toPaise(rate.costRate) : 0;
    const centiHours = Math.round(log.hours * 100);
    if (log.status === "approved") {
      valuePaise += Math.round((centiHours * bill) / 100);
      if (log.date.getTime() >= since) recentHours += log.hours;
      approvedHours += log.hours;
      costPaise += Math.round((centiHours * cost) / 100);
      if (log.billable) {
        billableApprovedHours += log.hours;
        billedPaise += Math.round((centiHours * bill) / 100);
      }
    } else {
      pendingHours += log.hours;
    }
  }

  const expenses = await expenseTotals(project._id);
  costPaise += expenses.costPaise;
  const budgetHours = details.budgetHours ?? 0;
  const budgetPaise = toPaise(details.budgetAmount ?? details.contractValue);
  const contractPaise = toPaise(details.contractValue);
  const fixedRevenue = ["fixed_price", "milestone_based"].includes(details.billingModel);
  const revenuePaise = fixedRevenue ? contractPaise : billedPaise + expenses.billablePaise;
  const usedHours = approvedHours;
  const burnRateHoursPerWeek = round(recentHours / 4);
  const remainingHours = budgetHours - usedHours;

  return {
    currency: details.currency ?? "INR",
    billingModel: details.billingModel,
    hours: {
      budget: budgetHours,
      approved: round(approvedHours),
      pending: round(pendingHours),
      billableApproved: round(billableApprovedHours),
      remaining: round(remainingHours),
      burnPercent: pct(usedHours, budgetHours),
    },
    burnRateHoursPerWeek,
    forecastExhaustionDate:
      burnRateHoursPerWeek > 0 && remainingHours > 0 ? new Date(Date.now() + (remainingHours / burnRateHoursPerWeek) * WEEK).toISOString().slice(0, 10) : null,
    money: {
      contractValue: fromPaise(contractPaise),
      budgetAmount: fromPaise(budgetPaise),
      actualValue: fromPaise(valuePaise),
      billedAmount: fromPaise(billedPaise),
      burnPercent: pct(valuePaise + expenses.costPaise, budgetPaise),
      expenses: fromPaise(expenses.costPaise),
      billableExpenses: fromPaise(expenses.billablePaise),
    },
    margin: {
      revenue: fromPaise(revenuePaise),
      cost: fromPaise(costPaise),
      margin: fromPaise(revenuePaise - costPaise),
      marginPercent: pct(revenuePaise - costPaise, revenuePaise),
    },
    missingRates,
  };
}

export async function checkBudgetAlerts(projectId: any) {
  const project = await Project.findById(projectId).lean();
  if (!project || project.type !== "service" || !project.serviceDetails) return [];
  const org = await Organization.findById(project.orgId).lean();
  const thresholds = [...(org?.budgetAlertThresholds ?? [50, 80, 100])].sort((a, b) => a - b);
  const financials = await computeFinancials(project);
  const burn = Math.max(financials.hours.burnPercent ?? 0, financials.money.burnPercent ?? 0);
  const fired = [];

  for (const threshold of thresholds) {
    if (burn < threshold) continue;
    const updated = await Project.updateOne(
      { _id: project._id, "serviceDetails.alertsSent": { $ne: threshold } },
      { $addToSet: { "serviceDetails.alertsSent": threshold } }
    );
    if (updated.modifiedCount === 0) continue;
    fired.push(threshold);

    const managers = await RoleBinding.find({
      status: "active",
      $or: [
        { scopeType: "project", scopeId: project._id, roleCode: "PM" },
        { scopeType: "client", scopeId: project.clientId, roleCode: "AM" },
        { scopeType: "workspace", scopeId: project.workspaceId, roleCode: "AM" },
      ],
    }).lean();
    await notify({
      userIds: [project.projectManagerId, ...managers.map((m) => m.userId)],
      orgId: project.orgId,
      type: "budget_threshold",
      title: `${project.code} has used ${burn}% of its budget (${threshold}% threshold)`,
      entityType: "Project",
      entityId: project._id,
      projectId: project._id,
    });
    await recordAudit({ orgId: project.orgId, action: "budget.threshold_reached", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { threshold, burn } });
  }
  return fired;
}

export async function getProjectBudget(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "budget.view", { project });
  const access = await fieldAccess(user, project);

  if (project.type === "product") {
    const items = await WorkItem.find({ projectId: project._id, archivedAt: null, status: { $ne: "cancelled" } }).select("storyPoints estimateHours status").lean();
    const logs = await TimeLog.aggregate([{ $match: { projectId: project._id, status: "approved" } }, { $group: { _id: null, hours: { $sum: "$hours" } } }]);
    const done = items.filter((i) => i.status === "done");
    return {
      type: "product",
      effort: {
        totalPoints: items.reduce((s, i) => s + (i.storyPoints ?? 0), 0),
        donePoints: done.reduce((s, i) => s + (i.storyPoints ?? 0), 0),
        estimatedHours: round(items.reduce((s, i) => s + (i.estimateHours ?? 0), 0)),
        approvedHours: round(logs[0]?.hours ?? 0),
      },
    };
  }

  const financials = await computeFinancials(project);
  const result: any = { type: "service", currency: financials.currency, hours: financials.hours, burnRateHoursPerWeek: financials.burnRateHoursPerWeek, forecastExhaustionDate: financials.forecastExhaustionDate };
  if (access.budgetMoney) {
    result.billingModel = financials.billingModel;
    result.money = financials.money;
  }
  if (access.margin) result.margin = financials.margin;
  if (access.billRates) result.missingRates = financials.missingRates;
  return result;
}

export async function utilization(user: AuthUser, query: any) {
  await authorize(user, "report.view.financial", query.workspaceId ? { workspaceId: query.workspaceId } : {});
  const from = query.from ?? new Date(Date.now() - 4 * WEEK);
  const to = query.to ?? new Date();
  const weeks = Math.max(1, (to.getTime() - from.getTime()) / WEEK);

  const projectFilter: Record<string, any> = { orgId: user.orgId };
  if (query.workspaceId) projectFilter.workspaceId = query.workspaceId;
  const projectIds = await Project.find(projectFilter).distinct("_id");

  const rows = await TimeLog.aggregate([
    { $match: { projectId: { $in: projectIds }, date: { $gte: from, $lte: to }, status: { $in: ["approved", "submitted"] } } },
    { $group: { _id: { userId: "$userId", billable: "$billable" }, hours: { $sum: "$hours" } } },
  ]);
  const users = await User.find({ orgId: user.orgId, isExternal: false, status: "active" }).select("name designation capacityHoursPerWeek").lean();

  return users.map((u) => {
    const total = rows.filter((r) => r._id.userId.toString() === u._id.toString()).reduce((s, r) => s + r.hours, 0);
    const billable = rows.filter((r) => r._id.userId.toString() === u._id.toString() && r._id.billable).reduce((s, r) => s + r.hours, 0);
    const capacity = (u.capacityHoursPerWeek ?? 40) * weeks;
    return {
      userId: u._id,
      name: u.name,
      designation: u.designation,
      totalHours: round(total),
      billableHours: round(billable),
      capacityHours: round(capacity),
      utilizationPercent: pct(total, capacity),
      billablePercent: pct(billable, total),
    };
  });
}

async function invoiceRows(user: AuthUser, clientId: string, from: Date, to: Date) {
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId }).lean();
  if (!client) throw new HttpError(404, "Client not found");
  await authorize(user, "invoice.export", { clientId, project: { orgId: user.orgId, type: "service" } });

  const projects = await Project.find({ orgId: user.orgId, clientId, type: "service" }).lean();
  const rows = [];
  for (const project of projects) {
    const card = project.serviceDetails?.rateCardId ? await RateCard.findOne({ _id: project.serviceDetails.rateCardId, orgId: project.orgId, status: "active" }).lean() : null;
    const logs = await TimeLog.find({ projectId: project._id, status: "approved", billable: true, date: { $gte: from, $lte: to } })
      .populate("userId", "name designation")
      .populate("workItemId", "key title")
      .sort({ date: 1 })
      .lean();
    for (const log of logs as any[]) {
      const rate = findRate(card, log.userId._id.toString(), log.userId.designation, log.date);
      const ratePaise = rate ? toPaise(rate.billRate) : 0;
      rows.push({
        client: client.name,
        projectCode: project.code,
        sowId: project.serviceDetails?.sowId,
        date: log.date.toISOString().slice(0, 10),
        person: log.userId.name,
        designation: log.userId.designation,
        workItem: log.workItemId?.key,
        description: log.description,
        hours: log.hours,
        rate: rate ? fromPaise(ratePaise) : "",
        amount: fromPaise(Math.round((Math.round(log.hours * 100) * ratePaise) / 100)),
        currency: project.serviceDetails?.currency ?? "INR",
      });
    }
  }
  return { client, rows };
}

export async function invoiceExport(user: AuthUser, query: any) {
  const { client, rows } = await invoiceRows(user, query.clientId, query.from, query.to);
  await recordAudit({ user, action: "invoice.exported", entityType: "Client", entityId: client._id, metadata: { from: query.from, to: query.to, rows: rows.length } });
  const totalPaise = rows.reduce((s, r) => s + toPaise(r.amount), 0);
  if (query.format === "json") return { client: client.name, rows, totalHours: round(rows.reduce((s, r) => s + r.hours, 0)), totalAmount: fromPaise(totalPaise) };
  const headers = ["client", "projectCode", "sowId", "date", "person", "designation", "workItem", "description", "hours", "rate", "amount", "currency"];
  return toCsv(headers, rows.map((r: any) => headers.map((h) => r[h])));
}

export async function billableSummary(user: AuthUser, query: any) {
  await authorize(user, "report.view.financial");
  const from = query.from ?? new Date(Date.now() - 4 * WEEK);
  const to = query.to ?? new Date();
  const projects = await Project.find({ orgId: user.orgId, type: "service" }).lean();
  const clients = new Map((await Client.find({ orgId: user.orgId }).lean()).map((c) => [c._id.toString(), c.name]));
  const showMoney = await can(user, "invoice.export");

  const summary: Record<string, any> = {};
  for (const project of projects) {
    const logs = await TimeLog.find({ projectId: project._id, status: "approved", date: { $gte: from, $lte: to } }).lean();
    const key = project.clientId?.toString() ?? "none";
    summary[key] ??= { clientId: key, client: clients.get(key), billableHours: 0, nonBillableHours: 0, projects: 0 };
    summary[key].projects += 1;
    for (const log of logs) summary[key][log.billable ? "billableHours" : "nonBillableHours"] += log.hours;
  }
  return { from, to, showMoney, clients: Object.values(summary).map((s: any) => ({ ...s, billableHours: round(s.billableHours), nonBillableHours: round(s.nonBillableHours) })) };
}
