import mongoose from "mongoose";
import PDFDocument from "pdfkit";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { deliverEmail } from "../notifications/mailer.js";
import { branding } from "../organizations/branding.service.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { findRate, fromPaise, toPaise } from "../rate-cards/rate-card.service.js";
import { RateCard } from "../rate-cards/rate-card.model.js";
import { authorize, can, loadVisibleProject } from "../roles/authorization.service.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { approvalSummary, holdsRole, requirementFor } from "../approval-rules/approval-rule.service.js";
import { Expense } from "../expenses/expense.model.js";
import { Invoice } from "./invoice.model.js";

const DAY = 24 * 60 * 60 * 1000;
const dec = (paise: number) => mongoose.Types.Decimal128.fromString(fromPaise(paise));

async function loadForBilling(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  if (project.type !== "service" || !project.clientId) throw new HttpError(422, "Invoices are for service projects with a client");
  await authorize(user, "invoice.export", { project, clientId: project.clientId.toString() });
  return project;
}

async function nextNumber(orgId: string) {
  const year = new Date().getUTCFullYear();
  const last = await Invoice.findOne({ orgId, number: new RegExp(`^INV-${year}-`) }).sort({ number: -1 }).select("number").lean();
  const seq = last ? Number(last.number.split("-")[2]) + 1 : 1;
  return `INV-${year}-${String(seq).padStart(4, "0")}`;
}

async function save(user: AuthUser, project: any, data: { source: "milestones" | "hours"; lines: any[]; taxPercent?: number; dueInDays?: number; notes?: string; periodFrom?: Date; periodTo?: Date }) {
  const org = await Organization.findById(user.orgId).lean();
  const subtotal = data.lines.reduce((s, l) => s + l.amountPaise, 0);
  const taxPercent = data.taxPercent ?? org?.invoiceDetails?.defaultTaxPercent ?? 0;
  const tax = Math.round((subtotal * taxPercent) / 100);
  const issueDate = new Date();
  const terms = data.dueInDays ?? org?.invoiceDetails?.paymentTermsDays ?? 15;
  const currency = project.serviceDetails?.currency ?? org?.currency ?? "INR";
  const rule = await requirementFor(user.orgId, "invoice", (subtotal + tax) / 100, currency, 0);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await Invoice.create({
        orgId: user.orgId,
        number: await nextNumber(user.orgId),
        clientId: project.clientId,
        projectId: project._id,
        source: data.source,
        periodFrom: data.periodFrom,
        periodTo: data.periodTo,
        lines: data.lines.map((l) => ({ description: l.description, quantity: l.quantity, unit: l.unit, rate: dec(l.ratePaise), amount: dec(l.amountPaise), milestoneId: l.milestoneId })),
        currency,
        approvalsRequired: rule.required,
        approverRoles: rule.roles,
        approvalRule: rule.ruleName,
        subtotal: dec(subtotal),
        taxPercent,
        taxAmount: dec(tax),
        total: dec(subtotal + tax),
        issueDate,
        dueDate: new Date(issueDate.getTime() + terms * DAY),
        notes: data.notes,
        createdBy: user.id,
      });
    } catch (err: any) {
      if (err?.code !== 11000 || attempt === 4) throw err;
    }
  }
  throw new HttpError(500, "Could not number the invoice");
}

export function present(invoice: any) {
  const money = (v: any) => (v === undefined || v === null ? undefined : v.toString());
  return {
    ...invoice,
    approval: approvalSummary(invoice.approvals, invoice.approvalsRequired ?? 0),
    subtotal: money(invoice.subtotal),
    taxAmount: money(invoice.taxAmount),
    total: money(invoice.total),
    lines: (invoice.lines ?? []).map((l: any) => ({ ...l, rate: money(l.rate), amount: money(l.amount) })),
  };
}

export async function billableMilestones(user: AuthUser, projectId: string) {
  const project = await loadForBilling(user, projectId);
  const milestones = await Milestone.find({ projectId: project._id, isBillingMilestone: true, billingStatus: "ready_for_invoice" }).sort({ dueDate: 1 }).lean();
  return milestones.map((m) => ({ _id: m._id, name: m.name, dueDate: m.dueDate, completedAt: m.completedAt, billingAmount: m.billingAmount?.toString() }));
}

async function expenseLines(projectId: any) {
  const rows = await Expense.find({ projectId, status: "approved", billable: true, invoiceId: null }).sort({ date: 1 }).lean();
  return {
    ids: rows.map((r) => r._id),
    lines: rows.map((r) => {
      const amount = toPaise(r.amount);
      return { description: `Expense: ${r.description} (${r.date.toISOString().slice(0, 10)})`, quantity: 1, unit: "expense", ratePaise: amount, amountPaise: amount };
    }),
  };
}

async function claimExpenses(invoiceId: any, ids: any[]) {
  if (!ids.length) return;
  const res = await Expense.updateMany({ _id: { $in: ids }, invoiceId: null }, { invoiceId });
  if (res.modifiedCount !== ids.length) {
    await Expense.updateMany({ invoiceId }, { $unset: { invoiceId: 1 } });
    throw new HttpError(409, "Some expenses were invoiced at the same time. Please try again");
  }
}

export async function billableExpenses(user: AuthUser, projectId: string) {
  const project = await loadForBilling(user, projectId);
  const rows = await Expense.find({ projectId: project._id, status: "approved", billable: true, invoiceId: null }).select("description amount date").sort({ date: 1 }).lean();
  return rows.map((r) => ({ _id: r._id, description: r.description, date: r.date, amount: r.amount.toString() }));
}

export async function invoiceFromMilestones(user: AuthUser, data: { projectId: string; milestoneIds: string[]; taxPercent?: number; dueInDays?: number; notes?: string; includeExpenses?: boolean }) {
  const project = await loadForBilling(user, data.projectId);
  const claimed = [];
  try {
    for (const id of data.milestoneIds) {
      const m = await Milestone.findOneAndUpdate({ _id: id, projectId: project._id, isBillingMilestone: true, billingStatus: "ready_for_invoice" }, { billingStatus: "invoiced" }, { returnDocument: "after" }).lean();
      if (!m) throw new HttpError(422, "Every milestone must be a completed billing milestone that is not invoiced yet");
      claimed.push(m);
    }
    const lines = claimed.map((m) => {
      const amount = toPaise(m.billingAmount);
      return { description: `Milestone: ${m.name}`, quantity: 1, unit: "milestone", ratePaise: amount, amountPaise: amount, milestoneId: m._id };
    });
    const extra = data.includeExpenses ? await expenseLines(project._id) : { ids: [], lines: [] };
    const invoice = await save(user, project, { source: "milestones", lines: [...lines, ...extra.lines], taxPercent: data.taxPercent, dueInDays: data.dueInDays, notes: data.notes });
    try {
      await claimExpenses(invoice._id, extra.ids);
    } catch (err) {
      await Invoice.deleteOne({ _id: invoice._id });
      throw err;
    }
    await recordAudit({ user, action: "invoice.created", entityType: "Invoice", entityId: invoice._id, projectId: project._id, metadata: { number: invoice.number, milestones: claimed.length } });
    return present(invoice.toObject());
  } catch (err) {
    if (claimed.length) await Milestone.updateMany({ _id: { $in: claimed.map((m) => m._id) } }, { billingStatus: "ready_for_invoice" });
    throw err;
  }
}

export async function invoiceFromHours(user: AuthUser, data: { projectId: string; from: Date; to: Date; taxPercent?: number; dueInDays?: number; notes?: string; includeExpenses?: boolean }) {
  const project = await loadForBilling(user, data.projectId);
  const card = project.serviceDetails?.rateCardId ? await RateCard.findOne({ _id: project.serviceDetails.rateCardId, orgId: project.orgId, status: "active" }).lean() : null;
  if (!card) throw new HttpError(422, "This project needs an active rate card to bill hours");
  const logs = await TimeLog.find({ projectId: project._id, status: "approved", billable: true, invoiceId: null, date: { $gte: data.from, $lte: data.to } }).lean();
  if (logs.length === 0) throw new HttpError(422, "No approved, billable, un-invoiced hours in this period");
  const users = new Map((await User.find({ _id: { $in: logs.map((l) => l.userId) } }).select("name designation").lean()).map((u) => [u._id.toString(), u]));

  const groups = new Map<string, { description: string; centiHours: number; ratePaise: number }>();
  for (const log of logs) {
    const u = users.get(log.userId.toString());
    const rate = findRate(card, log.userId.toString(), u?.designation, log.date);
    if (!rate) throw new HttpError(422, `No rate for ${u?.name ?? "a team member"} on ${log.date.toISOString().slice(0, 10)}`);
    const ratePaise = toPaise(rate.billRate);
    const label = u?.designation || u?.name || "Team member";
    const key = `${label}|${ratePaise}`;
    const group = groups.get(key) ?? { description: `${label} — professional services`, centiHours: 0, ratePaise };
    group.centiHours += Math.round(log.hours * 100);
    groups.set(key, group);
  }
  const lines = [...groups.values()].map((g) => ({ description: g.description, quantity: g.centiHours / 100, unit: "hour", ratePaise: g.ratePaise, amountPaise: Math.round((g.centiHours * g.ratePaise) / 100) }));
  const extra = data.includeExpenses ? await expenseLines(project._id) : { ids: [], lines: [] };
  const invoice = await save(user, project, { source: "hours", lines: [...lines, ...extra.lines], taxPercent: data.taxPercent, dueInDays: data.dueInDays, notes: data.notes, periodFrom: data.from, periodTo: data.to });
  try {
    await claimExpenses(invoice._id, extra.ids);
  } catch (err) {
    await Invoice.deleteOne({ _id: invoice._id });
    throw err;
  }
  const marked = await TimeLog.updateMany({ _id: { $in: logs.map((l) => l._id) }, invoiceId: null }, { invoiceId: invoice._id });
  if (marked.modifiedCount !== logs.length) {
    await TimeLog.updateMany({ invoiceId: invoice._id }, { $unset: { invoiceId: 1 } });
    await Invoice.deleteOne({ _id: invoice._id });
    throw new HttpError(409, "Some hours were invoiced at the same time. Please try again");
  }
  await recordAudit({ user, action: "invoice.created", entityType: "Invoice", entityId: invoice._id, projectId: project._id, metadata: { number: invoice.number, hours: logs.length } });
  return present(invoice.toObject());
}

export async function listInvoices(user: AuthUser, query: any) {
  if (user.isExternal || !(await can(user, "invoice.export"))) {
    if (!query.projectId) throw new HttpError(403, "Missing permission: invoice.export");
  }
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.projectId) {
    await loadForBilling(user, query.projectId);
    filter.projectId = query.projectId;
  }
  if (query.clientId) filter.clientId = query.clientId;
  if (query.status) filter.status = query.status;
  const invoices = await Invoice.find(filter).populate("clientId", "name").populate("projectId", "code name").sort({ createdAt: -1 }).limit(500).lean();
  return invoices.map(present);
}

async function loadInvoice(user: AuthUser, invoiceId: string) {
  const invoice = await Invoice.findOne({ _id: invoiceId, orgId: user.orgId });
  if (!invoice) throw new HttpError(404, "Invoice not found");
  await loadForBilling(user, invoice.projectId.toString());
  return invoice;
}

export async function getInvoice(user: AuthUser, invoiceId: string) {
  return present((await loadInvoice(user, invoiceId)).toObject());
}

function assertApproved(invoice: any) {
  const summary = approvalSummary(invoice.approvals, invoice.approvalsRequired ?? 0);
  if (!summary.complete) throw new HttpError(422, `This invoice needs ${summary.remaining} more approval${summary.remaining === 1 ? "" : "s"}${invoice.approvalRule ? ` (rule: ${invoice.approvalRule})` : ""} before it can be sent or marked paid`);
}

export async function approveInvoice(user: AuthUser, invoiceId: string) {
  const invoice = await loadInvoice(user, invoiceId);
  if (invoice.status !== "draft") throw new HttpError(422, "Only draft invoices need approval");
  if (invoice.createdBy.toString() === user.id) throw new HttpError(403, "Someone other than the creator must approve this invoice");
  if (!(await holdsRole(user, invoice.approverRoles ?? []))) throw new HttpError(403, `Approval needs one of these roles: ${(invoice.approverRoles ?? []).join(", ")}`);
  if ((invoice.approvals ?? []).some((a: any) => a.userId?.toString() === user.id)) throw new HttpError(409, "You already approved this invoice");
  if (approvalSummary(invoice.approvals, invoice.approvalsRequired ?? 0).complete) throw new HttpError(409, "This invoice is already fully approved");
  invoice.approvals.push({ userId: user.id as any, at: new Date() });
  await invoice.save();
  const summary = approvalSummary(invoice.approvals, invoice.approvalsRequired ?? 0);
  await recordAudit({ user, action: "invoice.approved", entityType: "Invoice", entityId: invoice._id, projectId: invoice.projectId, metadata: summary });
  if (summary.complete) await notify({ userIds: [invoice.createdBy], orgId: user.orgId, type: "general", title: `${invoice.number} is fully approved and ready to send` });
  return present(invoice.toObject());
}

export async function setStatus(user: AuthUser, invoiceId: string, status: "sent" | "paid" | "void") {
  const invoice = await loadInvoice(user, invoiceId);
  const allowed: Record<string, string[]> = { draft: ["sent", "paid", "void"], sent: ["paid", "void"], paid: [], void: [] };
  if (!allowed[invoice.status]!.includes(status)) throw new HttpError(422, `Cannot change a ${invoice.status} invoice to ${status}`);
  if (status !== "void") assertApproved(invoice);
  invoice.status = status;
  if (status === "sent") invoice.sentAt = new Date();
  if (status === "paid") invoice.paidAt = new Date();
  if (status === "void") {
    invoice.voidedAt = new Date();
    const milestoneIds = invoice.lines.map((l) => l.milestoneId).filter(Boolean);
    if (milestoneIds.length) await Milestone.updateMany({ _id: { $in: milestoneIds }, billingStatus: "invoiced" }, { billingStatus: "ready_for_invoice" });
    await TimeLog.updateMany({ invoiceId: invoice._id }, { $unset: { invoiceId: 1 } });
    await Expense.updateMany({ invoiceId: invoice._id }, { $unset: { invoiceId: 1 } });
  }
  await invoice.save();
  await recordAudit({ user, action: `invoice.${status}`, entityType: "Invoice", entityId: invoice._id, projectId: invoice.projectId });
  return present(invoice.toObject());
}

export async function renderPdf(invoiceDoc: any) {
  const invoice = present(typeof invoiceDoc.toObject === "function" ? invoiceDoc.toObject() : invoiceDoc);
  const [org, client, project] = await Promise.all([
    Organization.findById(invoice.orgId).lean(),
    Client.findById(invoice.clientId?._id ?? invoice.clientId).lean(),
    Project.findById(invoice.projectId?._id ?? invoice.projectId).lean(),
  ]);
  const details: any = org?.invoiceDetails ?? {};
  const brand = await branding(invoice.orgId);
  const fmt = (v: any) => `${invoice.currency} ${Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const day = (d: any) => (d ? new Date(d).toISOString().slice(0, 10) : "");

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const left = 48;
    const right = doc.page.width - 48;
    const width = right - left;

    if (brand.logo) {
      try {
        doc.image(brand.logo, left, 40, { fit: [150, 46] });
        doc.font("Helvetica-Bold").fontSize(11).fillColor("#151617").text(org?.name ?? "", left, 92);
      } catch {
        doc.font("Helvetica-Bold").fontSize(20).fillColor("#151617").text(org?.name ?? "Invoice", left, 48);
      }
    } else {
      doc.font("Helvetica-Bold").fontSize(20).fillColor("#151617").text(org?.name ?? "Invoice", left, 48);
    }
    doc.font("Helvetica").fontSize(9).fillColor("#555555");
    if (details.address) doc.text(details.address, { width: 260 });
    if (details.taxId) doc.text(`Tax ID: ${details.taxId}`);

    doc.font("Helvetica-Bold").fontSize(22).fillColor(invoice.status === "void" ? "#999999" : brand.color).text(invoice.status === "void" ? "VOID" : "INVOICE", left, 48, { width, align: "right" });
    doc.font("Helvetica").fontSize(9).fillColor("#151617");
    doc.text(`Invoice no: ${invoice.number}`, left, 78, { width, align: "right" });
    doc.text(`Issue date: ${day(invoice.issueDate)}`, { width, align: "right" });
    doc.text(`Due date: ${day(invoice.dueDate)}`, { width, align: "right" });
    if (invoice.periodFrom) doc.text(`Period: ${day(invoice.periodFrom)} to ${day(invoice.periodTo)}`, { width, align: "right" });

    let y = Math.max(doc.y, 150) + 16;
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#888888").text("BILL TO", left, y);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#151617").text(client?.companyName || client?.name || "", left, y + 12);
    doc.font("Helvetica").fontSize(9).fillColor("#555555");
    if (client?.billingAddress) doc.text(client.billingAddress, { width: 260 });
    if (client?.taxId) doc.text(`Tax ID: ${client.taxId}`);
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#888888").text("PROJECT", left + width / 2, y);
    doc.font("Helvetica").fontSize(10).fillColor("#151617").text(`${project?.code ?? ""} ${project?.name ?? ""}`, left + width / 2, y + 12, { width: width / 2 });
    if (project?.serviceDetails?.sowId) doc.fontSize(9).fillColor("#555555").text(`SOW: ${project.serviceDetails.sowId}`, left + width / 2);

    y = Math.max(doc.y, y + 60) + 20;
    const cols = [
      { label: "Description", w: width * 0.5, align: "left" as const },
      { label: "Qty", w: width * 0.12, align: "right" as const },
      { label: "Rate", w: width * 0.18, align: "right" as const },
      { label: "Amount", w: width * 0.2, align: "right" as const },
    ];
    doc.rect(left, y, width, 22).fill(brand.color);
    let x = left;
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#ffffff");
    for (const c of cols) {
      doc.text(c.label, x + 6, y + 7, { width: c.w - 12, align: c.align });
      x += c.w;
    }
    y += 22;
    doc.font("Helvetica").fontSize(9).fillColor("#151617");
    for (const line of invoice.lines) {
      const values = [line.description, `${line.quantity}${line.unit === "hour" ? " h" : ""}`, fmt(line.rate), fmt(line.amount)];
      const h = Math.max(20, doc.heightOfString(line.description, { width: cols[0]!.w - 12 }) + 10);
      if (y + h > doc.page.height - 160) {
        doc.addPage();
        y = 48;
      }
      x = left;
      values.forEach((v, i) => {
        doc.text(v, x + 6, y + 5, { width: cols[i]!.w - 12, align: cols[i]!.align });
        x += cols[i]!.w;
      });
      y += h;
      doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor("#dddddd").stroke();
    }

    y += 10;
    const totals = [
      ["Subtotal", fmt(invoice.subtotal)],
      [`Tax (${invoice.taxPercent}%)`, fmt(invoice.taxAmount)],
      ["Total due", fmt(invoice.total)],
    ];
    totals.forEach(([label, value], i) => {
      const bold = i === totals.length - 1;
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9).fillColor("#151617");
      doc.text(label!, left + width * 0.5, y, { width: width * 0.3, align: "right" });
      doc.text(value!, left + width * 0.8, y, { width: width * 0.2 - 6, align: "right" });
      y += bold ? 18 : 14;
    });

    y += 20;
    doc.font("Helvetica").fontSize(9).fillColor("#555555");
    if (details.bankDetails) {
      doc.font("Helvetica-Bold").fillColor("#151617").text("Payment details", left, y);
      doc.font("Helvetica").fillColor("#555555").text(details.bankDetails, { width });
    }
    if (invoice.notes) {
      doc.moveDown();
      doc.font("Helvetica-Bold").fillColor("#151617").text("Notes");
      doc.font("Helvetica").fillColor("#555555").text(invoice.notes, { width });
    }
    doc.end();
  });
}

export async function invoicePdf(user: AuthUser, invoiceId: string) {
  const invoice = await loadInvoice(user, invoiceId);
  return { number: invoice.number, buffer: await renderPdf(invoice) };
}

export async function emailInvoice(user: AuthUser, invoiceId: string, to?: string) {
  const invoice = await loadInvoice(user, invoiceId);
  if (invoice.status === "void") throw new HttpError(422, "A void invoice cannot be sent");
  assertApproved(invoice);
  const client = await Client.findById(invoice.clientId).lean();
  const project = await Project.findById(invoice.projectId).select("code name").lean();
  const org = await Organization.findById(user.orgId).select("name").lean();
  const recipient = to || client?.email || client?.contacts?.find((c: any) => c.isPrimary && c.email)?.email || client?.contacts?.find((c: any) => c.email)?.email;
  if (!recipient) throw new HttpError(422, "The client has no billing email. Add one or enter an address");
  const buffer = await renderPdf(invoice);
  const p = present(invoice.toObject());
  const status = await deliverEmail(
    recipient,
    `Invoice ${invoice.number} from ${org?.name ?? "us"}`,
    `Hello,\n\nPlease find attached invoice ${invoice.number} for ${project?.code} ${project?.name}.\n\nAmount due: ${invoice.currency} ${p.total}\nDue date: ${invoice.dueDate.toISOString().slice(0, 10)}\n\nThank you for your business.\n${org?.name ?? ""}`,
    [{ filename: `${invoice.number}.pdf`, content: buffer, contentType: "application/pdf" }]
  );
  if (status === "failed") throw new HttpError(502, "The email could not be sent. Check SMTP settings");
  if (invoice.status === "draft") {
    invoice.status = "sent";
    invoice.sentAt = new Date();
    await invoice.save();
  }
  await recordAudit({ user, action: "invoice.emailed", entityType: "Invoice", entityId: invoice._id, projectId: invoice.projectId, metadata: { to: recipient } });
  return { sentTo: recipient, status: invoice.status };
}
