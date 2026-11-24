import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { ChangeRequest } from "../change-requests/change-request.model.js";
import { Client } from "../clients/client.model.js";
import { Invoice } from "../invoices/invoice.model.js";
import { present, renderPdf } from "../invoices/invoice.service.js";
import { Milestone } from "../milestones/milestone.model.js";
import { visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const DAY = 24 * 60 * 60 * 1000;
const DONE = ["done", "accepted"];

function clientOnly(user: AuthUser) {
  if (!user.isExternal || !user.clientId) throw new HttpError(403, "The client portal is for client accounts");
}

export async function home(user: AuthUser) {
  clientOnly(user);
  const client = await Client.findOne({ _id: user.clientId, orgId: user.orgId }).select("name companyName").lean();
  const projects = await visibleProjects(user, { status: { $nin: ["archived", "cancelled", "draft"] } });
  const rows: any[] = [];
  const awaitingReview: any[] = [];
  const recent: any[] = [];
  const requests: any[] = [];
  const contacts = new Map<string, any>();
  const projectIds: any[] = [];

  for (const project of projects) {
    const access = await workItemFilter(user, project);
    if (access === null) continue;
    projectIds.push(project._id);
    const base = { projectId: project._id, archivedAt: null, ...access };
    const [total, done, overdue, nextMilestone, review, completed, myRequests] = await Promise.all([
      WorkItem.countDocuments({ ...base, status: { $ne: "cancelled" }, type: { $ne: "client_request" } }),
      WorkItem.countDocuments({ ...base, status: { $in: DONE }, type: { $ne: "client_request" } }),
      WorkItem.countDocuments({ ...base, status: { $nin: [...DONE, "cancelled"] }, dueDate: { $lt: new Date() }, type: { $ne: "client_request" } }),
      Milestone.findOne({ projectId: project._id, kind: "milestone", status: { $in: ["pending", "in_progress"] } }).sort({ dueDate: 1 }).select("name dueDate").lean(),
      WorkItem.find({ ...base, type: "deliverable", status: "submitted_to_client" }).select("key title dueDate").lean(),
      WorkItem.find({ ...base, status: { $in: DONE }, completedAt: { $gte: new Date(Date.now() - 14 * DAY) } }).select("key title completedAt").sort({ completedAt: -1 }).limit(10).lean(),
      WorkItem.find({ ...base, type: "client_request", status: { $ne: "cancelled" } }).select("key title status createdAt").sort({ createdAt: -1 }).limit(10).lean(),
    ]);
    rows.push({
      _id: project._id,
      code: project.code,
      name: project.name,
      status: project.status,
      startDate: project.startDate,
      dueDate: project.dueDate,
      progress: { total, done, percent: total ? Math.round((done / total) * 100) : 0, overdue },
      nextMilestone,
    });
    awaitingReview.push(...review.map((r) => ({ ...r, project: project.code, kind: "deliverable" })));
    recent.push(...completed.map((c) => ({ ...c, project: project.code })));
    requests.push(...myRequests.map((r) => ({ ...r, project: project.code })));
    for (const id of [project.projectManagerId, project.ownerId].filter(Boolean)) contacts.set(id!.toString(), project.code);
  }

  const [crs, milestones, invoices, people] = await Promise.all([
    ChangeRequest.find({ projectId: { $in: projectIds }, status: "internally_approved" }).select("number title projectId hoursImpact newEndDate estimatedCost").lean(),
    Milestone.find({ projectId: { $in: projectIds }, kind: "milestone", status: { $in: ["pending", "in_progress"] }, dueDate: { $lte: new Date(Date.now() + 30 * DAY) } }).select("name dueDate projectId").sort({ dueDate: 1 }).limit(10).lean(),
    Invoice.find({ orgId: user.orgId, clientId: user.clientId, status: { $in: ["sent", "paid"] } }).populate("projectId", "code name").sort({ issueDate: -1 }).limit(20).lean(),
    User.find({ _id: { $in: [...contacts.keys()] }, status: "active" }).select("name email designation").lean(),
  ]);
  const code = (id: any) => rows.find((r) => r._id.toString() === id.toString())?.code;

  return {
    client: { name: client?.companyName || client?.name },
    projects: rows,
    awaitingReview,
    changeRequests: crs.map((c) => ({ _id: c._id, number: c.number, title: c.title, project: code(c.projectId), projectId: c.projectId, hoursImpact: c.hoursImpact, newEndDate: c.newEndDate, estimatedCost: c.estimatedCost?.toString() })),
    milestones: milestones.map((m) => ({ ...m, project: code(m.projectId) })),
    recent: recent.sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime()).slice(0, 12),
    requests,
    invoices: invoices.map((i) => {
      const p: any = present(i);
      return { _id: p._id, number: p.number, total: p.total, currency: p.currency, status: p.status, issueDate: p.issueDate, dueDate: p.dueDate, project: p.projectId?.code, overdue: p.status === "sent" && new Date(p.dueDate) < new Date() };
    }),
    contacts: people.map((p) => ({ name: p.name, email: p.email, designation: p.designation, project: contacts.get(p._id.toString()) })),
  };
}

export async function invoicePdf(user: AuthUser, invoiceId: string) {
  clientOnly(user);
  const invoice = await Invoice.findOne({ _id: invoiceId, orgId: user.orgId, clientId: user.clientId, status: { $in: ["sent", "paid"] } });
  if (!invoice) throw new HttpError(404, "Invoice not found");
  await recordAudit({ user, action: "invoice.downloaded_by_client", entityType: "Invoice", entityId: invoice._id, projectId: invoice.projectId });
  return { number: invoice.number, buffer: await renderPdf(invoice) };
}
