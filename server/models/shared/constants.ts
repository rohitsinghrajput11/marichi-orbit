// Enum values shared across models. Each `as const` array doubles as the
// Mongoose enum and the source of its TypeScript union type.

export const PROJECT_TYPES = ["product", "service"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

// PR-3
export const PROJECT_STATUSES = [
  "draft",
  "planned",
  "active",
  "on_hold",
  "completed",
  "cancelled",
  "archived",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

// PR-4
export const PROJECT_HEALTH = ["on_track", "at_risk", "off_track"] as const;
export type ProjectHealth = (typeof PROJECT_HEALTH)[number];

export const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

// RB-5 / B9.2
export const VISIBILITIES = ["internal", "shared_with_client"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

// A6.6 / A4
export const BILLING_MODELS = ["fixed_price", "time_and_material", "retainer", "milestone_based"] as const;
export type BillingModel = (typeof BILLING_MODELS)[number];

// A7.2. "change_request" is intentionally absent: change requests live in their
// own ChangeRequest model (approval workflow + money), not in the task engine.
export const WORK_ITEM_TYPES = [
  "epic",
  "user_story",
  "deliverable",
  "task",
  "sub_task",
  "bug",
  "client_request",
] as const;
export type WorkItemType = (typeof WORK_ITEM_TYPES)[number];

export const WORK_ITEM_TYPES_BY_PROJECT_TYPE: Record<ProjectType, readonly WorkItemType[]> = {
  product: ["epic", "user_story", "task", "sub_task", "bug"],
  service: ["deliverable", "task", "sub_task", "bug", "client_request"],
};

// A7.1 hierarchy. Enforced in the service layer (needs the parent document);
// exported here so API code and tests share one definition.
export const ALLOWED_PARENT_TYPES: Record<WorkItemType, readonly WorkItemType[]> = {
  epic: [],
  user_story: ["epic"],
  deliverable: [], // parent is a Milestone/Phase via milestoneId, not a work item
  task: ["user_story", "deliverable", "epic"],
  sub_task: ["task", "bug"],
  bug: ["user_story"],
  client_request: [],
};

export const MAX_WORK_ITEM_DEPTH = 4;

// A7.4 default workflow. Status is stored as a string so custom workflows
// (AD-3) can add statuses; these are the built-in defaults.
export const DEFAULT_WORK_ITEM_STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "blocked",
  "cancelled",
  "submitted_to_client",
  "accepted",
  "rejected",
] as const;
export type DefaultWorkItemStatus = (typeof DEFAULT_WORK_ITEM_STATUSES)[number];

export const BUG_SEVERITIES = ["critical", "major", "minor", "trivial"] as const;
export type BugSeverity = (typeof BUG_SEVERITIES)[number];

export const ESTIMATE_UNITS = ["hours", "story_points"] as const;
export type EstimateUnit = (typeof ESTIMATE_UNITS)[number];

export const DEPENDENCY_TYPES = ["blocks", "relates_to", "duplicates"] as const;
export type DependencyType = (typeof DEPENDENCY_TYPES)[number];

export const MILESTONE_KINDS = ["phase", "milestone"] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];

export const MILESTONE_STATUSES = ["not_started", "in_progress", "completed", "accepted", "cancelled"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const SPRINT_STATUSES = ["planned", "active", "completed", "cancelled"] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const RELEASE_STATUSES = ["planned", "in_progress", "released", "cancelled"] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

// TM-3 / TM-4
export const TIMESHEET_STATUSES = ["draft", "submitted", "partially_approved", "approved", "rejected"] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];

export const TIME_LOG_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export type TimeLogStatus = (typeof TIME_LOG_STATUSES)[number];

export const TIME_LOG_SOURCES = ["manual", "timer"] as const;
export type TimeLogSource = (typeof TIME_LOG_SOURCES)[number];

export const RATE_CARD_STATUSES = ["draft", "pending_approval", "active", "retired"] as const;
export type RateCardStatus = (typeof RATE_CARD_STATUSES)[number];

// F6 / B10
export const CHANGE_REQUEST_STATUSES = [
  "draft",
  "submitted",
  "internally_approved",
  "internally_rejected",
  "approved", // client approved: budget/dates may now be applied
  "client_rejected",
  "applied",
  "cancelled",
] as const;
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];

export const APPROVAL_DECISIONS = ["approved", "rejected"] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

export const RISK_LEVELS = ["very_low", "low", "medium", "high", "very_high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const RISK_STATUSES = ["open", "mitigating", "closed", "occurred"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];

export const ISSUE_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const USER_STATUSES = ["invited", "active", "suspended", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const EXTERNAL_USER_TYPES = ["client", "contractor", "guest"] as const;
export type ExternalUserType = (typeof EXTERNAL_USER_TYPES)[number];

export const AUTH_PROVIDERS = ["local", "google", "microsoft"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const GROUP_KINDS = ["group", "team", "department"] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

export const GROUP_SOURCES = ["local", "idp"] as const;
export type GroupSource = (typeof GROUP_SOURCES)[number];

export const NOTIFICATION_CHANNELS = ["in_app", "email", "slack", "teams"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

// A11
export const NOTIFICATION_EVENTS = [
  "task_assigned",
  "mentioned",
  "status_changed",
  "due_tomorrow",
  "overdue",
  "comment_on_watched",
  "timesheet_due",
  "timesheet_approved",
  "timesheet_rejected",
  "budget_threshold",
  "deliverable_submitted",
  "deliverable_accepted",
  "deliverable_rejected",
  "cr_approved",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

// ---- Authorization (Part B) ----

// B3.2
export const ROLE_TIERS = ["T0", "T1", "T2", "T3", "T4", "T5"] as const;
export type RoleTier = (typeof ROLE_TIERS)[number];

export const ROLE_STATUSES = ["draft", "active", "retired"] as const;
export type RoleStatus = (typeof ROLE_STATUSES)[number];

// B4
export const SCOPE_TYPES = ["organization", "workspace", "client", "project", "work_item"] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export const SUBJECT_TYPES = ["user", "group", "service_account"] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export const BINDING_STATUSES = ["active", "suspended", "revoked", "expired"] as const;
export type BindingStatus = (typeof BINDING_STATUSES)[number];

// B9.1
export const SENSITIVITY_CLASSES = ["public", "internal", "confidential", "restricted"] as const;
export type SensitivityClass = (typeof SENSITIVITY_CLASSES)[number];

// B8
export const CONDITION_TYPES = [
  "is_owner",
  "is_assignee",
  "is_shared",
  "same_client",
  "project_type",
  "project_state",
  "team_member",
  "amount_limit",
  "not_self",
  "time_window",
  "network",
  "mfa_recent",
] as const;
export type ConditionType = (typeof CONDITION_TYPES)[number];

export const PERMISSION_ACTIONS = [
  "view",
  "create",
  "update",
  "delete",
  "manage",
  "assign",
  "approve",
  "export",
  "archive",
  "share",
  "submit",
  "accept",
  "upload",
  "download",
  "log",
  "unlock",
  "invite",
  "deactivate",
  "bulk",
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

// B10 / B10.1
export const SOD_RULE_TYPES = ["toxic_combination", "approval"] as const;
export type SodRuleType = (typeof SOD_RULE_TYPES)[number];

export const SOD_ENFORCEMENTS = ["block", "flag"] as const;
export type SodEnforcement = (typeof SOD_ENFORCEMENTS)[number];

// B17
export const AUDIT_CATEGORIES = [
  "access_administration",
  "authentication",
  "sensitive_data_access",
  "denied_request",
  "approval",
  "data_change",
  "data_export",
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AUDIT_DECISIONS = ["allow", "deny"] as const;
export type AuditDecision = (typeof AUDIT_DECISIONS)[number];

export const ACTOR_TYPES = ["user", "service_account", "system"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

// B9.3: default expiry for external bindings, in days.
export const EXTERNAL_ACCESS_DEFAULT_DAYS: Record<ExternalUserType, number> = {
  client: 365,
  contractor: 180,
  guest: 90,
};
