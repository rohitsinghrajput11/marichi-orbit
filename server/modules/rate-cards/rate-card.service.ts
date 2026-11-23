import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, matchingGrants } from "../roles/authorization.service.js";
import { RateCard } from "./rate-card.model.js";

export const toPaise = (value: any) => (value === null || value === undefined ? 0 : Math.round(Number(value.toString()) * 100));
export const fromPaise = (paise: number) => (paise / 100).toFixed(2);

async function rateAccess(user: AuthUser, project?: any) {
  const grants = await matchingGrants(user, "rate.view", project ? { project } : {});
  if (grants.length === 0) return "none";
  if (grants.some((g) => !g.conditions.includes("aggregate_only") && !g.conditions.includes("bill_rates_only"))) return "full";
  if (grants.some((g) => g.conditions.includes("bill_rates_only"))) return "bill";
  return "aggregate";
}

function shape(card: any, access: string) {
  const show = (list: any[]) =>
    list.map((e: any) => ({
      ...e,
      billRate: access === "full" || access === "bill" ? e.billRate.toString() : undefined,
      costRate: access === "full" ? e.costRate.toString() : undefined,
    }));
  const entries = show(card.entries);
  if (access === "aggregate") {
    const bill = card.entries.map((e: any) => toPaise(e.billRate));
    const cost = card.entries.map((e: any) => toPaise(e.costRate));
    const avg = (values: number[]) => (values.length ? fromPaise(Math.round(values.reduce((a, b) => a + b, 0) / values.length)) : null);
    return { _id: card._id, name: card.name, currency: card.currency, status: card.status, averageBillRate: avg(bill), averageCostRate: avg(cost), entryCount: entries.length };
  }
  const pendingChange = card.pendingChange ? { ...card.pendingChange, entries: show(card.pendingChange.entries ?? []) } : undefined;
  return { ...card, entries, pendingChange };
}

async function scopeFor(user: AuthUser, projectId?: string) {
  if (!projectId) return { project: undefined };
  const project = await Project.findOne({ _id: projectId, orgId: user.orgId }).lean();
  if (!project) throw new HttpError(404, "Project not found");
  return { project };
}

export async function listRateCards(user: AuthUser, projectId?: string) {
  const { project } = await scopeFor(user, projectId);
  const access = await rateAccess(user, project);
  if (access === "none") throw new HttpError(403, "Missing permission: rate.view");
  const filter: Record<string, any> = { orgId: user.orgId, status: { $ne: "retired" } };
  if (projectId) filter.$or = [{ projectId }, { projectId: null }];
  const cards = await RateCard.find(filter).sort({ createdAt: -1 }).lean();
  return cards.map((c) => shape(c, access));
}

export async function getRateCard(user: AuthUser, rateCardId: string) {
  const card = await RateCard.findOne({ _id: rateCardId, orgId: user.orgId }).lean();
  if (!card) throw new HttpError(404, "Rate card not found");
  const project = card.projectId ? await Project.findById(card.projectId).lean() : undefined;
  const access = await rateAccess(user, project);
  if (access === "none") throw new HttpError(404, "Rate card not found");
  return shape(card, access);
}

function toEntries(entries: any[]) {
  for (const e of entries) {
    if (!e.userId && !e.designation) throw new HttpError(400, "Each rate entry needs a userId or designation");
    if (e.effectiveTo && new Date(e.effectiveTo) < new Date(e.effectiveFrom)) throw new HttpError(400, "effectiveTo cannot be before effectiveFrom");
  }
  return entries.map((e) => ({
    ...e,
    billRate: mongoose.Types.Decimal128.fromString(String(e.billRate)),
    costRate: mongoose.Types.Decimal128.fromString(String(e.costRate)),
  }));
}

export async function createRateCard(user: AuthUser, data: any) {
  const { project } = await scopeFor(user, data.projectId);
  await authorize(user, "rate.manage", project ? { project } : {});
  const card = await RateCard.create({ ...data, entries: toEntries(data.entries), orgId: user.orgId, status: "pending_approval", createdBy: user.id });
  await recordAudit({ user, action: "rate_card.created", entityType: "RateCard", entityId: card._id, projectId: data.projectId });
  return card;
}

export async function updateRateCard(user: AuthUser, rateCardId: string, data: any) {
  const card = await RateCard.findOne({ _id: rateCardId, orgId: user.orgId });
  if (!card) throw new HttpError(404, "Rate card not found");
  const project = card.projectId ? await Project.findById(card.projectId).lean() : undefined;
  await authorize(user, "rate.manage", project ? { project } : {});
  if (card.status === "retired") throw new HttpError(422, "Retired rate cards cannot be edited");
  const before = card.toObject();
  if (card.status === "active") {
    card.set("pendingChange", {
      name: data.name ?? card.pendingChange?.name ?? card.name,
      entries: data.entries ? toEntries(data.entries) : card.pendingChange?.entries ?? card.entries,
      requestedBy: user.id,
      requestedAt: new Date(),
    });
  } else {
    if (data.name) card.name = data.name;
    if (data.entries) card.set("entries", toEntries(data.entries));
    card.createdBy = user.id as any;
    card.approvedBy = undefined as any;
  }
  await card.save();
  await recordAudit({ user, action: "rate_card.changed", entityType: "RateCard", entityId: card._id, before, after: card.toObject() });
  return card;
}

export async function approveRateCard(user: AuthUser, rateCardId: string) {
  const card = await RateCard.findOne({ _id: rateCardId, orgId: user.orgId, $or: [{ status: "pending_approval" }, { status: "active", pendingChange: { $exists: true } }] });
  if (!card) throw new HttpError(404, "Pending rate card not found");
  const project = card.projectId ? await Project.findById(card.projectId).lean() : undefined;
  const submittedBy = (card.pendingChange?.requestedBy ?? card.createdBy).toString();
  await authorize(user, "rate.manage", { ...(project ? { project } : {}), submittedBy });
  if (submittedBy === user.id) throw new HttpError(403, "A second Finance Manager or Super Admin must approve rate changes");
  if (card.pendingChange) {
    card.name = card.pendingChange.name ?? card.name;
    card.set("entries", card.pendingChange.entries);
    card.set("pendingChange", undefined);
  }
  card.status = "active";
  card.approvedBy = user.id as any;
  card.approvedAt = new Date();
  await card.save();
  await recordAudit({ user, action: "rate_card.approved", entityType: "RateCard", entityId: card._id });
  return card;
}

export async function discardRateChange(user: AuthUser, rateCardId: string) {
  const card = await RateCard.findOne({ _id: rateCardId, orgId: user.orgId, pendingChange: { $exists: true } });
  if (!card) throw new HttpError(404, "No pending change for this rate card");
  const project = card.projectId ? await Project.findById(card.projectId).lean() : undefined;
  await authorize(user, "rate.manage", project ? { project } : {});
  card.set("pendingChange", undefined);
  await card.save();
  await recordAudit({ user, action: "rate_card.change_discarded", entityType: "RateCard", entityId: card._id });
  return card;
}

export async function retireRateCard(user: AuthUser, rateCardId: string) {
  const card = await RateCard.findOne({ _id: rateCardId, orgId: user.orgId });
  if (!card) throw new HttpError(404, "Rate card not found");
  await authorize(user, "rate.manage");
  if (await Project.exists({ "serviceDetails.rateCardId": card._id, status: { $in: ["planned", "active", "on_hold"] } })) {
    throw new HttpError(422, "Rate card is used by active projects");
  }
  card.status = "retired";
  await card.save();
  await recordAudit({ user, action: "rate_card.retired", entityType: "RateCard", entityId: card._id });
  return card;
}

export function findRate(card: any, userId: string, designation: string | null | undefined, date: Date) {
  const active = (card?.entries ?? []).filter((e: any) => e.effectiveFrom <= date && (!e.effectiveTo || e.effectiveTo >= date));
  return active.find((e: any) => e.userId?.toString() === userId) ?? active.find((e: any) => designation && e.designation === designation) ?? null;
}
