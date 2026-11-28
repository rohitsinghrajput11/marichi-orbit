import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, can } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { ApprovalRule } from "./approval-rule.model.js";

export type Requirement = { required: number; roles: string[]; ruleName?: string; ruleId?: string };

export async function listRules(user: AuthUser) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  return ApprovalRule.find({ orgId: user.orgId }).sort({ entity: 1, minAmount: 1 }).lean();
}

export async function createRule(user: AuthUser, data: any) {
  await authorize(user, "org.settings.manage");
  const rule = await ApprovalRule.create({ ...data, orgId: user.orgId, createdBy: user.id });
  await recordAudit({ user, action: "approval_rule.created", entityType: "ApprovalRule", entityId: rule._id, after: rule.toObject() });
  return rule;
}

export async function updateRule(user: AuthUser, id: string, data: any) {
  await authorize(user, "org.settings.manage");
  const rule = await ApprovalRule.findOne({ _id: id, orgId: user.orgId });
  if (!rule) throw new HttpError(404, "Rule not found");
  const before = rule.toObject();
  for (const f of ["name", "entity", "minAmount", "currency", "approvalsRequired", "approverRoles", "active"]) if (data[f] !== undefined) rule.set(f, data[f]);
  await rule.save();
  await recordAudit({ user, action: "approval_rule.updated", entityType: "ApprovalRule", entityId: rule._id, before, after: rule.toObject() });
  return rule;
}

export async function deleteRule(user: AuthUser, id: string) {
  await authorize(user, "org.settings.manage");
  const rule = await ApprovalRule.findOneAndDelete({ _id: id, orgId: user.orgId });
  if (!rule) throw new HttpError(404, "Rule not found");
  await recordAudit({ user, action: "approval_rule.deleted", entityType: "ApprovalRule", entityId: rule._id, before: rule.toObject() });
}

export async function requirementFor(orgId: any, entity: "expense" | "invoice", amount: number, currency: string, fallback: number): Promise<Requirement> {
  const rules = await ApprovalRule.find({ orgId, entity, active: true, minAmount: { $lte: amount } }).sort({ minAmount: -1, approvalsRequired: -1 }).lean();
  const rule = rules.find((r) => !r.currency || r.currency === currency.toUpperCase());
  if (!rule) return { required: fallback, roles: [] };
  return { required: Math.max(rule.approvalsRequired, fallback), roles: rule.approverRoles ?? [], ruleName: rule.name, ruleId: rule._id.toString() };
}

export async function holdsRole(user: AuthUser, roles: string[]) {
  if (!roles.length) return true;
  if (await can(user, "org.settings.manage")) return true;
  return !!(await RoleBinding.exists({ userId: user.id, roleCode: { $in: roles }, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }));
}

export function approvalSummary(approvals: ArrayLike<unknown> | undefined | null, required: number) {
  const count = approvals?.length ?? 0;
  return { count, required, remaining: Math.max(0, required - count), complete: count >= required };
}
