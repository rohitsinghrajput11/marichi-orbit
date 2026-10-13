import { FieldPolicy } from "./field-policy.model.js";
import { Permission } from "./permission.model.js";
import { Role } from "./role.model.js";
import { PERMISSIONS, SYSTEM_ROLES, buildRolePermissions } from "./roles.data.js";
import { SeparationOfDutiesRule } from "./separation-of-duties-rule.model.js";

const FIELD_POLICIES = [
  { resource: "project", field: "serviceDetails.contractValue", sensitivity: "confidential", requiredPermission: "budget.view" },
  { resource: "project", field: "serviceDetails.budgetAmount", sensitivity: "confidential", requiredPermission: "budget.view" },
  { resource: "project", field: "serviceDetails.budgetHours", sensitivity: "confidential", requiredPermission: "budget.view" },
  { resource: "project", field: "serviceDetails.rateCardId", sensitivity: "restricted", requiredPermission: "rate.view" },
  { resource: "rateCard", field: "entries.costRate", sensitivity: "restricted", requiredPermission: "rate.view" },
  { resource: "rateCard", field: "entries.billRate", sensitivity: "restricted", requiredPermission: "rate.view" },
  { resource: "report", field: "margin", sensitivity: "restricted", requiredPermission: "margin.view" },
  { resource: "changeRequest", field: "estimatedCost", sensitivity: "confidential", requiredPermission: "budget.view" },
  { resource: "workItem", field: "estimateHours", sensitivity: "internal", requiredPermission: "comment.internal.view" },
  { resource: "comment", field: "visibility=internal", sensitivity: "internal", requiredPermission: "comment.internal.view" },
  { resource: "user", field: "phone", sensitivity: "restricted", requiredPermission: "user.update" },
];

const SOD_RULES = [
  { name: "Finance Manager + Project Manager on the same Service project", roleA: "FN", roleB: "PM", scope: "same_service_project", action: "block" },
  { name: "Client role + any internal role", roleA: "CL", roleB: "*internal", scope: "same_org", action: "block" },
  { name: "Security Admin + Super Admin held by the same person", roleA: "SEC", roleB: "SA", scope: "same_org", action: "flag" },
  { name: "Account Manager + Program Manager", roleA: "AM", roleB: "PG", scope: "same_org", action: "flag" },
];

export async function seedRbac() {
  for (const permission of PERMISSIONS) {
    const [resource, ...action] = permission.code.split(".");
    await Permission.updateOne(
      { code: permission.code },
      { $set: { resource, action: action.join("."), sensitivity: permission.sensitivity } },
      { upsert: true }
    );
  }

  const rolePermissions = buildRolePermissions();
  for (const role of SYSTEM_ROLES) {
    await Role.updateOne(
      { orgId: null, code: role.code },
      { $set: { ...role, orgId: null, isSystem: true, baseRoleCode: role.code, permissions: rolePermissions[role.code], status: "active" } },
      { upsert: true }
    );
  }

  for (const policy of FIELD_POLICIES) {
    await FieldPolicy.updateOne({ orgId: null, resource: policy.resource, field: policy.field }, { $set: policy }, { upsert: true });
  }
  for (const rule of SOD_RULES) {
    await SeparationOfDutiesRule.updateOne({ orgId: null, name: rule.name }, { $set: rule }, { upsert: true });
  }

  return { permissions: PERMISSIONS.length, roles: SYSTEM_ROLES.length, fieldPolicies: FIELD_POLICIES.length, sodRules: SOD_RULES.length };
}
