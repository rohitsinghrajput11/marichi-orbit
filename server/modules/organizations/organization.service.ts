import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize } from "../roles/authorization.service.js";
import { Organization } from "./organization.model.js";

const SECURITY_FIELDS = ["sessionIdleTimeoutMinutes", "mfaRequiredRoles"];
const DELEGATION_FIELDS = ["orgAdminCanManageRoles", "orgAdminCanViewBudgets"];
const GENERAL_FIELDS = [
  "name",
  "description",
  "logoUrl",
  "timeZone",
  "currency",
  "workingDays",
  "holidays",
  "budgetAlertThresholds",
  "crApprovalLimits",
  "executiveCrThreshold",
  "requireSubtasksDoneForDone",
  "requireAcceptanceCriteriaForDone",
  "customFields",
];

export async function getOrganization(user: AuthUser) {
  await authorize(user, "org.settings.view");
  const org = await Organization.findById(user.orgId).lean();
  if (!org) throw new HttpError(404, "Organization not found");
  return org;
}

export async function updateOrganization(user: AuthUser, data: Record<string, any>) {
  const org = await Organization.findById(user.orgId);
  if (!org) throw new HttpError(404, "Organization not found");

  const touchesSecurity = SECURITY_FIELDS.some((f) => data[f] !== undefined);
  const touchesDelegation = DELEGATION_FIELDS.some((f) => data[f] !== undefined);
  const touchesGeneral = GENERAL_FIELDS.some((f) => data[f] !== undefined);

  if (touchesSecurity) await authorize(user, "org.sso.manage");
  if (touchesDelegation) await authorize(user, "org.billing.manage");
  if (touchesGeneral) await authorize(user, "org.settings.manage");

  const before = org.toObject();
  for (const field of [...GENERAL_FIELDS, ...SECURITY_FIELDS, ...DELEGATION_FIELDS]) {
    if (data[field] !== undefined) org.set(field, data[field]);
  }
  await org.save();
  await recordAudit({
    user,
    action: touchesSecurity ? "org.security_updated" : "org.settings_updated",
    entityType: "Organization",
    entityId: org._id,
    before,
    after: org.toObject(),
  });
  return org;
}
