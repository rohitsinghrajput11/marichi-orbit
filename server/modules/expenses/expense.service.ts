import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { notify } from "../notifications/notification.service.js";
import { authorize, can, loadVisibleProject } from "../roles/authorization.service.js";
import { Expense } from "./expense.model.js";

const money = (v: any) => (v === undefined || v === null ? undefined : v.toString());
const present = (e: any) => ({ ...e, amount: money(e.amount) });

export async function listExpenses(user: AuthUser, projectId: string, query: { status?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const project = await loadVisibleProject(user, projectId);
  const manager = await can(user, "budget.manage", { project });
  const viewer = manager || (await can(user, "budget.view", { project }));
  const filter: Record<string, any> = { projectId: project._id };
  if (!viewer) filter.submittedBy = user.id;
  if (query.status) filter.status = query.status;
  const rows = await Expense.find(filter).populate("submittedBy", "name").populate("decidedBy", "name").populate("receiptAttachmentId", "fileName").sort({ date: -1 }).limit(500).lean();
  const approved = rows.filter((r) => r.status === "approved");
  const sum = (list: any[]) => list.reduce((s, r) => s + Math.round(Number(r.amount.toString()) * 100), 0) / 100;
  return {
    canApprove: manager,
    totals: { approved: sum(approved), billable: sum(approved.filter((r) => r.billable)), pending: sum(rows.filter((r) => r.status === "pending")), invoiced: sum(approved.filter((r) => r.invoiceId)) },
    items: rows.map((r: any) => ({ ...present(r), mine: r.submittedBy?._id?.toString() === user.id })),
  };
}

async function receiptCheck(projectId: any, attachmentId?: string) {
  if (!attachmentId) return;
  if (!(await Attachment.exists({ _id: attachmentId, projectId, deletedAt: null }))) throw new HttpError(400, "The receipt must be a file on this project");
}

export async function createExpense(user: AuthUser, projectId: string, data: any) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const project = await loadVisibleProject(user, projectId);
  const autoApprove = await can(user, "budget.manage", { project });
  if (!autoApprove) await authorize(user, "time.log.own", { project });
  if (["cancelled", "archived"].includes(project.status)) throw new HttpError(422, "This project is closed");
  await receiptCheck(project._id, data.receiptAttachmentId);
  const expense = await Expense.create({
    orgId: user.orgId,
    projectId: project._id,
    date: data.date,
    category: data.category ?? "other",
    description: data.description,
    amount: mongoose.Types.Decimal128.fromString(String(data.amount)),
    currency: project.serviceDetails?.currency ?? data.currency ?? "INR",
    billable: project.type === "service" ? !!data.billable : false,
    receiptAttachmentId: data.receiptAttachmentId,
    submittedBy: user.id,
    status: autoApprove ? "approved" : "pending",
    decidedBy: autoApprove ? user.id : undefined,
    decidedAt: autoApprove ? new Date() : undefined,
  });
  await recordAudit({ user, action: "expense.created", entityType: "Expense", entityId: expense._id, projectId: project._id, metadata: { amount: String(data.amount) } });
  if (!autoApprove) {
    await notify({ userIds: [project.projectManagerId], orgId: user.orgId, type: "general", title: `${user.name} added an expense on ${project.code}: ${data.description} (${expense.currency} ${data.amount})`, projectId: project._id, skipUserId: user.id });
  }
  return present(expense.toObject());
}

async function load(user: AuthUser, expenseId: string) {
  const expense = await Expense.findOne({ _id: expenseId, orgId: user.orgId });
  if (!expense) throw new HttpError(404, "Expense not found");
  const project = await loadVisibleProject(user, expense.projectId.toString());
  return { expense, project };
}

export async function updateExpense(user: AuthUser, expenseId: string, data: any) {
  const { expense, project } = await load(user, expenseId);
  const manager = await can(user, "budget.manage", { project });
  if (expense.invoiceId) throw new HttpError(422, "This expense is already on an invoice");
  if (!manager && (expense.submittedBy.toString() !== user.id || expense.status !== "pending")) throw new HttpError(403, "Only pending expenses you added can be edited");
  await receiptCheck(project._id, data.receiptAttachmentId);
  for (const field of ["date", "category", "description", "receiptAttachmentId"]) if (data[field] !== undefined) expense.set(field, data[field]);
  if (data.amount !== undefined) expense.amount = mongoose.Types.Decimal128.fromString(String(data.amount));
  if (data.billable !== undefined && project.type === "service") expense.billable = data.billable;
  await expense.save();
  await recordAudit({ user, action: "expense.updated", entityType: "Expense", entityId: expense._id, projectId: project._id });
  return present(expense.toObject());
}

export async function deleteExpense(user: AuthUser, expenseId: string) {
  const { expense, project } = await load(user, expenseId);
  if (expense.invoiceId) throw new HttpError(422, "This expense is already on an invoice");
  const manager = await can(user, "budget.manage", { project });
  if (!manager && (expense.submittedBy.toString() !== user.id || expense.status !== "pending")) throw new HttpError(403, "Not allowed");
  await expense.deleteOne();
  await recordAudit({ user, action: "expense.deleted", entityType: "Expense", entityId: expense._id, projectId: project._id });
}

export async function decideExpense(user: AuthUser, expenseId: string, decision: "approved" | "rejected", reason?: string) {
  const { expense, project } = await load(user, expenseId);
  await authorize(user, "budget.manage", { project });
  if (expense.submittedBy.toString() === user.id) throw new HttpError(403, "Someone else must approve your expense");
  if (expense.invoiceId) throw new HttpError(422, "This expense is already on an invoice");
  if (decision === "rejected" && !reason) throw new HttpError(400, "Give a reason when rejecting");
  expense.status = decision;
  expense.decidedBy = user.id as any;
  expense.decidedAt = new Date();
  expense.reason = reason;
  await expense.save();
  await recordAudit({ user, action: `expense.${decision}`, entityType: "Expense", entityId: expense._id, projectId: project._id });
  await notify({ userIds: [expense.submittedBy], orgId: user.orgId, type: "general", title: `Your expense "${expense.description}" on ${project.code} was ${decision}${reason ? `: ${reason}` : ""}`, projectId: project._id });
  return present(expense.toObject());
}

export async function expenseTotals(projectId: any) {
  const rows = await Expense.find({ projectId, status: "approved" }).select("amount billable").lean();
  let costPaise = 0;
  let billablePaise = 0;
  for (const r of rows) {
    const paise = Math.round(Number(r.amount.toString()) * 100);
    costPaise += paise;
    if (r.billable) billablePaise += paise;
  }
  return { costPaise, billablePaise };
}
