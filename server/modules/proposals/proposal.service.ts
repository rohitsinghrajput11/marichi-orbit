import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import PDFDocument from "pdfkit";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { AuthToken } from "../auth/auth-token.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { createClient } from "../clients/client.service.js";
import { Milestone } from "../milestones/milestone.model.js";
import { deliverEmail } from "../notifications/mailer.js";
import { notify } from "../notifications/notification.service.js";
import { branding, tint } from "../organizations/branding.service.js";
import { Organization } from "../organizations/organization.model.js";
import { createProject } from "../projects/project.service.js";
import { fromPaise, toPaise } from "../rate-cards/rate-card.service.js";
import { authorize, can } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { Workspace } from "../workspaces/workspace.model.js";
import { Proposal } from "./proposal.model.js";

const DAY = 24 * 60 * 60 * 1000;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const dec = (paise: number) => mongoose.Types.Decimal128.fromString(fromPaise(paise));
const appUrl = () => process.env.APP_BASE_URL ?? "http://localhost:3000";

function present(p: any) {
  const m = (v: any) => (v === undefined || v === null ? undefined : v.toString());
  const expired = p.status === "sent" && p.validUntil && new Date(p.validUntil) < new Date();
  return { ...p, status: expired ? "expired" : p.status, subtotal: m(p.subtotal), taxAmount: m(p.taxAmount), total: m(p.total), lines: (p.lines ?? []).map((l: any) => ({ ...l, rate: m(l.rate), amount: m(l.amount) })) };
}

function totals(lines: any[], taxPercent: number) {
  const built = lines.map((l) => {
    const ratePaise = toPaise(l.rate);
    const amountPaise = Math.round(Number(l.quantity) * ratePaise);
    return { description: l.description, quantity: Number(l.quantity), rate: dec(ratePaise), amount: dec(amountPaise), milestone: !!l.milestone, amountPaise };
  });
  const subtotal = built.reduce((s, l) => s + l.amountPaise, 0);
  const tax = Math.round((subtotal * taxPercent) / 100);
  return { lines: built.map(({ amountPaise, ...l }) => l), subtotal: dec(subtotal), taxAmount: dec(tax), total: dec(subtotal + tax) };
}

async function nextNumber(orgId: string) {
  const year = new Date().getUTCFullYear();
  const last = await Proposal.findOne({ orgId, number: new RegExp(`^PRP-${year}-`) }).sort({ number: -1 }).select("number").lean();
  return `PRP-${year}-${String(last ? Number(last.number.split("-")[2]) + 1 : 1).padStart(4, "0")}`;
}

async function validate(user: AuthUser, data: any) {
  const workspace = await Workspace.findOne({ _id: data.workspaceId, orgId: user.orgId, status: "active" }).lean();
  if (!workspace) throw new HttpError(400, "Pick an active workspace");
  await authorize(user, "project.create", { workspaceId: data.workspaceId, clientId: data.clientId });
  if (data.clientId) {
    if (!(await Client.exists({ _id: data.clientId, orgId: user.orgId, status: "active" }))) throw new HttpError(400, "Pick an active client");
  } else if (!data.prospect?.name) {
    throw new HttpError(400, "Pick a client or enter the prospect's name");
  }
  if (data.startDate && data.endDate && new Date(data.endDate) < new Date(data.startDate)) throw new HttpError(400, "End date cannot be before start date");
}

export async function listProposals(user: AuthUser, query: { status?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const filter: Record<string, any> = { orgId: user.orgId };
  if (!(await can(user, "client.manage"))) filter.createdBy = user.id;
  if (query.status && query.status !== "expired") filter.status = query.status;
  const rows = await Proposal.find(filter).populate("clientId", "name").populate("projectId", "code name").populate("createdBy", "name").sort({ createdAt: -1 }).limit(300).lean();
  return rows.map(present).filter((p) => !query.status || p.status === query.status);
}

async function load(user: AuthUser, id: string) {
  const proposal = await Proposal.findOne({ _id: id, orgId: user.orgId });
  if (!proposal) throw new HttpError(404, "Proposal not found");
  if (proposal.createdBy.toString() !== user.id && !(await can(user, "client.manage"))) throw new HttpError(404, "Proposal not found");
  return proposal;
}

export async function getProposal(user: AuthUser, id: string) {
  return present((await load(user, id)).toObject());
}

export async function createProposal(user: AuthUser, data: any) {
  await validate(user, data);
  const org = await Organization.findById(user.orgId).select("currency invoiceDetails").lean();
  const taxPercent = data.taxPercent ?? org?.invoiceDetails?.defaultTaxPercent ?? 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const proposal = await Proposal.create({
        ...data,
        clientId: data.clientId || undefined,
        prospect: data.clientId ? undefined : data.prospect,
        currency: data.currency ?? org?.currency ?? "INR",
        taxPercent,
        ...totals(data.lines, taxPercent),
        validUntil: data.validUntil ?? new Date(Date.now() + 30 * DAY),
        number: await nextNumber(user.orgId),
        orgId: user.orgId,
        createdBy: user.id,
      });
      await recordAudit({ user, action: "proposal.created", entityType: "Proposal", entityId: proposal._id });
      return present(proposal.toObject());
    } catch (err: any) {
      if (err?.code !== 11000 || attempt === 4) throw err;
    }
  }
}

export async function updateProposal(user: AuthUser, id: string, data: any) {
  const proposal = await load(user, id);
  if (!["draft", "sent"].includes(proposal.status)) throw new HttpError(422, `A ${proposal.status} proposal cannot be edited`);
  const merged = { ...proposal.toObject(), ...data };
  await validate(user, { ...merged, workspaceId: merged.workspaceId.toString(), clientId: merged.clientId?.toString() });
  for (const f of ["title", "summary", "workspaceId", "billingModel", "currency", "startDate", "endDate", "validUntil", "terms", "contractText", "requireSignature"]) if (data[f] !== undefined) proposal.set(f, data[f]);
  if (data.clientId !== undefined) proposal.set("clientId", data.clientId || undefined);
  if (data.prospect !== undefined) proposal.set("prospect", data.prospect);
  if (data.lines || data.taxPercent !== undefined) {
    const taxPercent = data.taxPercent ?? proposal.taxPercent;
    const t = totals(data.lines ?? proposal.lines.map((l: any) => ({ ...l.toObject?.() ?? l, rate: l.rate.toString() })), taxPercent);
    proposal.set({ ...t, taxPercent });
  }
  await proposal.save();
  await recordAudit({ user, action: "proposal.updated", entityType: "Proposal", entityId: proposal._id });
  return present(proposal.toObject());
}

async function recipient(proposal: any, to?: string) {
  if (to) return to.toLowerCase();
  if (proposal.prospect?.email) return proposal.prospect.email;
  if (proposal.clientId) {
    const client = await Client.findById(proposal.clientId).lean();
    return client?.email || client?.contacts?.find((c: any) => c.isPrimary && c.email)?.email || client?.contacts?.find((c: any) => c.email)?.email;
  }
  return undefined;
}

export async function sendProposal(user: AuthUser, id: string, to?: string) {
  const proposal = await load(user, id);
  if (!["draft", "sent"].includes(proposal.status)) throw new HttpError(422, `A ${proposal.status} proposal cannot be sent`);
  if (!proposal.lines.length) throw new HttpError(422, "Add at least one line before sending");
  const email = await recipient(proposal, to);
  if (!email) throw new HttpError(422, "Enter the email address to send it to");
  await AuthToken.deleteMany({ purpose: "proposal", "data.proposalId": proposal._id.toString() });
  const token = randomBytes(24).toString("base64url");
  const expires = proposal.validUntil && proposal.validUntil > new Date() ? new Date(proposal.validUntil.getTime() + 30 * DAY) : new Date(Date.now() + 60 * DAY);
  await AuthToken.create({ purpose: "proposal", tokenHash: hash(token), expiresAt: expires, data: { proposalId: proposal._id.toString() } });
  const org = await Organization.findById(user.orgId).select("name").lean();
  const p = present(proposal.toObject());
  const link = `${appUrl()}/proposal?token=${token}`;
  const status = await deliverEmail(
    email,
    `Proposal ${proposal.number}: ${proposal.title}`,
    `Hello${proposal.prospect?.name ? ` ${proposal.prospect.name}` : ""},\n\n${org?.name ?? "We"} sent you a proposal for "${proposal.title}".\n\nTotal: ${proposal.currency} ${p.total}${proposal.validUntil ? `\nValid until: ${proposal.validUntil.toISOString().slice(0, 10)}` : ""}\n\nReview and accept it online:\n${link}\n\nThe PDF is attached.\n\n${user.name}`,
    [{ filename: `${proposal.number}.pdf`, content: await renderPdf(proposal), contentType: "application/pdf" }]
  );
  if (status === "failed") throw new HttpError(502, "The email could not be sent. Check SMTP settings");
  proposal.status = "sent";
  proposal.sentAt = new Date();
  await proposal.save();
  await recordAudit({ user, action: "proposal.sent", entityType: "Proposal", entityId: proposal._id, metadata: { to: email } });
  return { sentTo: email, link };
}

async function byToken(token: string) {
  const record = await AuthToken.findOne({ tokenHash: hash(token), purpose: "proposal", expiresAt: { $gt: new Date() } }).lean();
  if (!record) throw new HttpError(404, "This link is invalid or has expired");
  const proposal = await Proposal.findById(record.data?.proposalId);
  if (!proposal) throw new HttpError(404, "This link is invalid or has expired");
  return proposal;
}

export async function publicView(token: string) {
  const proposal = await byToken(token);
  if (!proposal.viewedAt) {
    proposal.viewedAt = new Date();
    await proposal.save();
    await notify({ userIds: [proposal.createdBy], orgId: proposal.orgId, type: "general", title: `${proposal.number} "${proposal.title}" was opened by the client`, email: false });
  }
  const [org, client, author] = await Promise.all([
    Organization.findById(proposal.orgId).select("name logoUrl invoiceDetails.address").lean(),
    proposal.clientId ? Client.findById(proposal.clientId).select("name companyName").lean() : null,
    User.findById(proposal.createdBy).select("name email").lean(),
  ]);
  const p: any = present(proposal.toObject());
  return {
    from: { name: org?.name, address: org?.invoiceDetails?.address, logoUrl: org?.logoUrl, contact: author ? { name: author.name, email: author.email } : undefined },
    to: client ? { name: client.companyName || client.name } : { name: proposal.prospect?.company || proposal.prospect?.name },
    number: p.number,
    title: p.title,
    summary: p.summary,
    terms: p.terms,
    contractText: p.contractText,
    requireSignature: p.requireSignature !== false,
    signature: p.signature?.signedAt ? { name: p.signature.name, title: p.signature.title, signedAt: p.signature.signedAt, valid: documentHash(p) === p.signature.documentHash } : undefined,
    currency: p.currency,
    lines: p.lines.map((l: any) => ({ description: l.description, quantity: l.quantity, rate: l.rate, amount: l.amount })),
    subtotal: p.subtotal,
    taxPercent: p.taxPercent,
    taxAmount: p.taxAmount,
    total: p.total,
    startDate: p.startDate,
    endDate: p.endDate,
    validUntil: p.validUntil,
    status: p.status,
    acceptedByName: p.acceptedByName,
    acceptedAt: p.acceptedAt,
  };
}

function creatorAuth(user: any): AuthUser {
  return { id: user._id.toString(), orgId: user.orgId.toString(), name: user.name, email: user.email, isExternal: false, clientId: null, isClientAdmin: false, department: user.department ?? null, sessionId: "proposal-acceptance" };
}

export async function convert(proposal: any) {
  const creator = await User.findOne({ _id: proposal.createdBy, status: "active" }).lean();
  if (!creator) throw new HttpError(422, "The person who created this proposal is no longer active");
  const auth = creatorAuth(creator);
  let clientId = proposal.clientId?.toString();
  if (!clientId) {
    const name = proposal.prospect.company || proposal.prospect.name;
    const existing = await Client.findOne({ orgId: proposal.orgId, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).lean();
    if (existing) clientId = existing._id.toString();
    else {
      const client: any = await createClient(auth, { name, companyName: proposal.prospect.company || undefined, email: proposal.prospect.email || undefined, contacts: proposal.prospect.name ? [{ name: proposal.prospect.name, email: proposal.prospect.email || undefined, isPrimary: true }] : undefined });
      clientId = client._id.toString();
    }
    proposal.clientId = clientId;
  }
  const start = proposal.startDate ?? new Date();
  const end = proposal.endDate ?? new Date(start.getTime() + 90 * DAY);
  const project: any = await createProject(auth, {
    name: proposal.title,
    type: "service",
    workspaceId: proposal.workspaceId.toString(),
    clientId,
    description: proposal.summary,
    status: "planned",
    startDate: start,
    dueDate: end,
    serviceDetails: { sowId: proposal.number, billingModel: proposal.billingModel, contractValue: proposal.subtotal.toString(), currency: proposal.currency },
  });
  const milestoneLines = proposal.lines.filter((l: any) => l.milestone);
  for (const [i, line] of milestoneLines.entries()) {
    const due = new Date(start.getTime() + ((end.getTime() - start.getTime()) * (i + 1)) / milestoneLines.length);
    await Milestone.create({ name: line.description.slice(0, 200), orgId: proposal.orgId, projectId: project._id, isBillingMilestone: true, billingAmount: line.amount, dueDate: due });
  }
  proposal.projectId = project._id;
  await proposal.save();
  return project;
}

export function documentHash(p: any) {
  const m = (v: any) => (v === undefined || v === null ? null : v.toString());
  const canonical = JSON.stringify({
    number: p.number,
    title: p.title,
    summary: p.summary ?? null,
    currency: p.currency,
    lines: (p.lines ?? []).map((l: any) => [l.description, l.quantity, m(l.rate), m(l.amount), !!l.milestone]),
    subtotal: m(p.subtotal),
    taxPercent: p.taxPercent,
    total: m(p.total),
    startDate: p.startDate ? new Date(p.startDate).toISOString() : null,
    endDate: p.endDate ? new Date(p.endDate).toISOString() : null,
    terms: p.terms ?? null,
    contractText: p.contractText ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function accept(token: string, data: { name: string; email?: string; title?: string; agree?: boolean }, meta: { ip?: string; userAgent?: string } = {}) {
  const proposal = await byToken(token);
  if (proposal.requireSignature !== false) {
    if (!data.email) throw new HttpError(400, "Enter your email to sign");
    if (data.agree !== true) throw new HttpError(400, "Tick the box to agree to sign electronically");
  }
  if (proposal.status === "accepted") throw new HttpError(409, "This proposal was already accepted");
  if (proposal.status !== "sent") throw new HttpError(422, `This proposal is ${proposal.status}`);
  if (proposal.validUntil && proposal.validUntil < new Date(new Date().setUTCHours(0, 0, 0, 0))) throw new HttpError(422, "This proposal has expired. Please ask for an updated one");
  const signedAt = new Date();
  const signature = proposal.requireSignature !== false ? { name: data.name, email: data.email!.toLowerCase(), title: data.title, signedAt, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300), documentHash: documentHash(proposal.toObject()) } : undefined;
  const claimed = await Proposal.findOneAndUpdate({ _id: proposal._id, status: "sent" }, { status: "accepted", acceptedAt: signedAt, acceptedByName: data.name, ...(signature ? { signature } : {}) }, { returnDocument: "after" });
  if (!claimed) throw new HttpError(409, "This proposal was already answered");
  await recordAudit({ orgId: claimed.orgId, action: signature ? "proposal.signed" : "proposal.accepted", entityType: "Proposal", entityId: claimed._id, metadata: { by: data.name, email: signature?.email, hash: signature?.documentHash }, ip: meta.ip });
  if (signature) {
    const signed = await renderPdf(claimed);
    const creator = await User.findById(claimed.createdBy).select("email").lean();
    const subject = `Signed: ${claimed.number} ${claimed.title}`;
    const body = `${claimed.number} "${claimed.title}" was signed electronically by ${signature.name} (${signature.email}) on ${signedAt.toISOString().replace("T", " ").slice(0, 19)} UTC.\n\nThe signed copy with the signature certificate is attached.\nDocument fingerprint (SHA-256): ${signature.documentHash}`;
    const files = [{ filename: `${claimed.number}-signed.pdf`, content: signed, contentType: "application/pdf" }];
    await deliverEmail(signature.email, subject, body, files).catch(() => null);
    if (creator?.email && creator.email !== signature.email) await deliverEmail(creator.email, subject, body, files).catch(() => null);
  }
  let project: any = null;
  let problem: string | undefined;
  try {
    project = await convert(claimed);
  } catch (err: any) {
    problem = err.message;
  }
  await notify({
    userIds: [claimed.createdBy],
    orgId: claimed.orgId,
    type: "general",
    title: project ? `🎉 ${claimed.number} accepted by ${data.name}. Project ${project.code} was created` : `${claimed.number} accepted by ${data.name}, but the project could not be created: ${problem}`,
    ...(project ? { entityType: "Project", entityId: project._id, projectId: project._id } : {}),
  });
  return { accepted: true };
}

export async function decline(token: string, data: { reason?: string }) {
  const proposal = await byToken(token);
  if (proposal.status !== "sent") throw new HttpError(422, `This proposal is ${proposal.status}`);
  proposal.status = "declined";
  proposal.declinedAt = new Date();
  proposal.declineReason = data.reason;
  await proposal.save();
  await recordAudit({ orgId: proposal.orgId, action: "proposal.declined", entityType: "Proposal", entityId: proposal._id });
  await notify({ userIds: [proposal.createdBy], orgId: proposal.orgId, type: "general", title: `${proposal.number} "${proposal.title}" was declined${data.reason ? `: ${data.reason}` : ""}` });
  return { declined: true };
}

export async function retryConvert(user: AuthUser, id: string) {
  const proposal = await load(user, id);
  if (proposal.status !== "accepted" || proposal.projectId) throw new HttpError(422, "Only accepted proposals without a project can be converted");
  const project = await convert(proposal);
  return { projectId: project._id, code: project.code };
}

export async function setStatus(user: AuthUser, id: string, status: "draft" | "declined") {
  const proposal = await load(user, id);
  if (proposal.status === "accepted") throw new HttpError(422, "An accepted proposal cannot change status");
  proposal.status = status;
  await proposal.save();
  if (status === "draft") await AuthToken.deleteMany({ purpose: "proposal", "data.proposalId": proposal._id.toString() });
  return present(proposal.toObject());
}

export async function deleteProposal(user: AuthUser, id: string) {
  const proposal = await load(user, id);
  if (proposal.status === "accepted") throw new HttpError(422, "Accepted proposals are kept for the record");
  await AuthToken.deleteMany({ purpose: "proposal", "data.proposalId": proposal._id.toString() });
  await proposal.deleteOne();
  await recordAudit({ user, action: "proposal.deleted", entityType: "Proposal", entityId: proposal._id });
}

export async function renderPdf(doc: any) {
  const p: any = present(typeof doc.toObject === "function" ? doc.toObject() : doc);
  const [org, client] = await Promise.all([Organization.findById(p.orgId).lean(), p.clientId ? Client.findById(p.clientId?._id ?? p.clientId).lean() : null]);
  const brand = await branding(p.orgId);
  const fmt = (v: any) => `${p.currency} ${Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const day = (d: any) => (d ? new Date(d).toISOString().slice(0, 10) : "");
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    pdf.on("data", (c: Buffer) => chunks.push(c));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    const left = 48;
    const width = pdf.page.width - 96;
    if (brand.logo) {
      try {
        pdf.image(brand.logo, left, 40, { fit: [150, 46] });
        pdf.font("Helvetica-Bold").fontSize(11).fillColor("#151617").text(org?.name ?? "", left, 92);
      } catch {
        pdf.font("Helvetica-Bold").fontSize(20).fillColor("#151617").text(org?.name ?? "", left, 48);
      }
    } else {
      pdf.font("Helvetica-Bold").fontSize(20).fillColor("#151617").text(org?.name ?? "", left, 48);
    }
    pdf.font("Helvetica").fontSize(9).fillColor("#555555");
    if (org?.invoiceDetails?.address) pdf.text(org.invoiceDetails.address, { width: 260 });
    pdf.font("Helvetica-Bold").fontSize(22).fillColor(brand.color).text("PROPOSAL", left, 48, { width, align: "right" });
    pdf.font("Helvetica").fontSize(9).fillColor("#151617").text(`No: ${p.number}`, left, 78, { width, align: "right" });
    pdf.text(`Date: ${day(p.createdAt)}`, { width, align: "right" });
    if (p.validUntil) pdf.text(`Valid until: ${day(p.validUntil)}`, { width, align: "right" });
    let y = Math.max(pdf.y, 140) + 16;
    pdf.font("Helvetica-Bold").fontSize(9).fillColor("#888888").text("PREPARED FOR", left, y);
    pdf.font("Helvetica-Bold").fontSize(11).fillColor("#151617").text(client?.companyName || client?.name || p.prospect?.company || p.prospect?.name || "", left, y + 12);
    y = pdf.y + 18;
    pdf.font("Helvetica-Bold").fontSize(15).fillColor("#151617").text(p.title, left, y, { width });
    if (p.summary) pdf.moveDown(0.5).font("Helvetica").fontSize(10).fillColor("#333333").text(p.summary, { width });
    if (p.startDate || p.endDate) pdf.moveDown(0.5).fontSize(9).fillColor("#555555").text(`Timeline: ${day(p.startDate) || "TBD"} to ${day(p.endDate) || "TBD"}`);
    y = pdf.y + 16;
    const cols = [width * 0.52, width * 0.12, width * 0.18, width * 0.18];
    pdf.rect(left, y, width, 22).fill(brand.color);
    let x = left;
    pdf.font("Helvetica-Bold").fontSize(9).fillColor("#ffffff");
    ["Item", "Qty", "Rate", "Amount"].forEach((h, i) => {
      pdf.text(h, x + 6, y + 7, { width: cols[i]! - 12, align: i ? "right" : "left" });
      x += cols[i]!;
    });
    y += 22;
    pdf.font("Helvetica").fontSize(9).fillColor("#151617");
    for (const l of p.lines) {
      const h = Math.max(20, pdf.heightOfString(l.description, { width: cols[0]! - 12 }) + 10);
      if (y + h > pdf.page.height - 160) {
        pdf.addPage();
        y = 48;
      }
      x = left;
      [l.description + (l.milestone ? "  (milestone)" : ""), String(l.quantity), fmt(l.rate), fmt(l.amount)].forEach((v, i) => {
        pdf.text(v, x + 6, y + 5, { width: cols[i]! - 12, align: i ? "right" : "left" });
        x += cols[i]!;
      });
      y += h;
      pdf.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor("#dddddd").stroke();
    }
    y += 10;
    for (const [label, value, bold] of [["Subtotal", fmt(p.subtotal), false], [`Tax (${p.taxPercent}%)`, fmt(p.taxAmount), false], ["Total", fmt(p.total), true]] as const) {
      pdf.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9);
      pdf.text(label, left + width * 0.5, y, { width: width * 0.3, align: "right" });
      pdf.text(value, left + width * 0.8, y, { width: width * 0.2 - 6, align: "right" });
      y += bold ? 18 : 14;
    }
    if (p.terms) {
      pdf.moveDown(2).font("Helvetica-Bold").fontSize(9).fillColor("#151617").text("Terms", left);
      pdf.font("Helvetica").fillColor("#555555").text(p.terms, { width });
    }
    if (p.contractText) {
      pdf.addPage();
      pdf.font("Helvetica-Bold").fontSize(15).fillColor(brand.color).text("Contract / Statement of work", left, 48);
      pdf.moveDown(0.6).font("Helvetica").fontSize(10).fillColor("#222222").text(p.contractText, { width, lineGap: 2 });
    }
    const sig = p.signature;
    if (sig?.signedAt) {
      pdf.addPage();
      pdf.font("Helvetica-Bold").fontSize(15).fillColor(brand.color).text("Signature certificate", left, 48);
      pdf.moveDown(0.3).font("Helvetica").fontSize(9).fillColor("#555555").text(`${p.number} · ${p.title}`, { width });
      let sy = pdf.y + 24;
      pdf.rect(left, sy, width, 110).lineWidth(1).strokeColor(tint(brand.color, 0.5)).stroke();
      pdf.font("Times-Italic").fontSize(30).fillColor("#151617").text(sig.name, left + 18, sy + 18, { width: width - 36 });
      pdf.moveTo(left + 18, sy + 62).lineTo(left + width - 18, sy + 62).lineWidth(0.6).strokeColor("#999999").stroke();
      pdf.font("Helvetica").fontSize(9).fillColor("#333333").text(`${sig.name}${sig.title ? `, ${sig.title}` : ""}${p.to ? "" : ""}`, left + 18, sy + 70);
      pdf.text(`Signed electronically on ${new Date(sig.signedAt).toISOString().replace("T", " ").slice(0, 19)} UTC`, left + 18, sy + 84);
      sy += 132;
      const rows: [string, string][] = [
        ["Signer email", sig.email ?? ""],
        ["IP address", sig.ip ?? "unknown"],
        ["Device", (sig.userAgent ?? "unknown").slice(0, 120)],
        ["Method", "Typed name with consent checkbox on a unique, private link"],
        ["Document fingerprint (SHA-256)", sig.documentHash ?? ""],
        ["Integrity check", documentHash(p) === sig.documentHash ? "Document unchanged since signing" : "WARNING: document changed after signing"],
      ];
      for (const [label, value] of rows) {
        pdf.font("Helvetica-Bold").fontSize(8.5).fillColor("#555555").text(label, left, sy, { width: 150 });
        pdf.font("Helvetica").fontSize(8.5).fillColor("#151617").text(value, left + 160, sy, { width: width - 160 });
        sy = Math.max(pdf.y, sy + 12) + 6;
      }
      pdf.moveDown(2).font("Helvetica").fontSize(8).fillColor("#888888").text("The signer agreed to sign this document electronically. This certificate records who signed, when, from where, and a fingerprint of the exact proposal content they accepted.", left, pdf.y, { width });
    }
    pdf.end();
  });
}

export async function proposalPdf(user: AuthUser, id: string) {
  const proposal = await load(user, id);
  return { number: proposal.number, buffer: await renderPdf(proposal) };
}

export async function signedPdf(user: AuthUser, id: string) {
  const proposal = await load(user, id);
  if (!proposal.signature?.signedAt) throw new HttpError(404, "This proposal has not been signed");
  return { number: `${proposal.number}-signed`, buffer: await renderPdf(proposal) };
}

export async function publicSignedPdf(token: string) {
  const proposal = await byToken(token);
  if (!proposal.signature?.signedAt) throw new HttpError(404, "This proposal has not been signed");
  return { number: `${proposal.number}-signed`, buffer: await renderPdf(proposal) };
}

export async function publicPdf(token: string) {
  const proposal = await byToken(token);
  return { number: proposal.number, buffer: await renderPdf(proposal) };
}
