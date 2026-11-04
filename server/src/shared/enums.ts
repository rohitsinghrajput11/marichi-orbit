/** Controlled vocabularies shared by models, validation schemas and services. */

export const PROJECT_TYPES = ["product", "service"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

/** PR-3 */
export const PROJECT_STATUSES = ["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** PR-4 */
export const PROJECT_HEALTH = ["on_track", "at_risk", "off_track"] as const;
export type ProjectHealth = (typeof PROJECT_HEALTH)[number];

export const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** A4: Fixed price, Time & Material, Retainer, Milestone-based. */
export const BILLING_MODELS = ["fixed_price", "time_and_material", "retainer", "milestone_based"] as const;
export type BillingModel = (typeof BILLING_MODELS)[number];

/** RB-5 / B9.2 */
export const VISIBILITIES = ["internal", "shared"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** A7.2. Change requests are first-class ChangeRequest records, not work items (see README). */
export const WORK_ITEM_TYPES = [
  "epic",
  "user_story",
  "feature",
  "task",
  "subtask",
  "bug",
  "deliverable",
  "client_request",
] as const;
export type WorkItemType = (typeof WORK_ITEM_TYPES)[number];

export const PRODUCT_ITEM_TYPES: readonly WorkItemType[] = ["epic", "user_story", "feature", "task", "subtask", "bug"];
export const SERVICE_ITEM_TYPES: readonly WorkItemType[] = ["deliverable", "task", "subtask", "bug", "client_request"];

/** Status categories let custom workflows (AD-3) add statuses without breaking business rules. */
export const STATUS_CATEGORIES = ["backlog", "todo", "in_progress", "review", "blocked", "done", "cancelled"] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const BUG_SEVERITIES = ["critical", "major", "minor", "trivial"] as const;

export const SCOPE_TYPES = ["organization", "workspace", "client", "project", "work_item"] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export const USER_STATUSES = ["invited", "active", "suspended", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DEPENDENCY_TYPES = ["blocks", "relates_to", "duplicates"] as const;
export type DependencyType = (typeof DEPENDENCY_TYPES)[number];

export const MILESTONE_KINDS = ["phase", "milestone"] as const;
export const MILESTONE_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const SPRINT_STATUSES = ["planned", "active", "closed"] as const;
export const RELEASE_STATUSES = ["planned", "in_progress", "approved", "released", "cancelled"] as const;

export const TIME_LOG_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export type TimeLogStatus = (typeof TIME_LOG_STATUSES)[number];
export const TIMESHEET_STATUSES = ["draft", "submitted", "partially_approved", "approved", "rejected"] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];

export const CR_STATUSES = [
  "raised",
  "impact_assessed",
  "internally_approved",
  "approved",
  "rejected_internal",
  "rejected_client",
  "withdrawn",
] as const;
export type CrStatus = (typeof CR_STATUSES)[number];

export const RISK_STATUSES = ["open", "mitigating", "occurred", "closed"] as const;
export const ISSUE_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export const ISSUE_SEVERITIES = ["low", "medium", "high", "critical"] as const;

export const CUSTOM_FIELD_TYPES = ["text", "number", "date", "dropdown", "user", "checkbox"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const WORKSPACE_TYPES = ["business_unit", "product_line", "client_portfolio", "other"] as const;
