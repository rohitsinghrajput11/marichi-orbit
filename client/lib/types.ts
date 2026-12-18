export type Ref = { _id: string; name?: string; email?: string };

export type User = {
  _id: string;
  orgId: string;
  name: string;
  email: string;
  status: "invited" | "active" | "suspended" | "deactivated";
  avatar?: string;
  isExternal?: boolean;
  clientId?: string;
  isClientAdmin?: boolean;
  designation?: string;
  department?: string;
  phone?: string;
  capacityHoursPerWeek?: number;
  leaveEntitlementDaysPerYear?: number;
  emailNotifications?: boolean;
  mfaEnabled?: boolean;
  lastLoginAt?: string;
  createdAt?: string;
};

export type Binding = {
  _id: string;
  roleCode: string;
  roleId?: string;
  scopeType: ScopeType;
  scopeId?: string;
  projectId?: string;
  expiresAt?: string;
  status?: string;
  userId?: Ref & { isExternal?: boolean; designation?: string };
  reason?: string;
  createdAt?: string;
};

export type ScopeType = "organization" | "workspace" | "client" | "project" | "work_item";

export type Role = {
  _id: string;
  code: string;
  name: string;
  description?: string;
  tier: "T1" | "T2" | "T3" | "T4";
  isSystem?: boolean;
  isExternal?: boolean;
  projectTypes?: string[];
  status: string;
  permissions: { code: string; conditions?: string[] }[];
};

export type Workspace = {
  _id: string;
  name: string;
  description?: string;
  type: string;
  status: "active" | "archived";
  financeVisibleToProgramManager?: boolean;
  projectCount?: number;
  createdAt?: string;
};

export type Contact = { _id?: string; name: string; email?: string; phone?: string; title?: string; isPrimary?: boolean };

export type Client = {
  _id: string;
  name: string;
  invitePending?: boolean;
  companyName?: string;
  email?: string;
  billingAddress?: string;
  taxId?: string;
  status: "active" | "inactive";
  contacts?: Contact[];
  projects?: { _id: string; code: string; name: string; status: string }[];
  contracts?: Contract[];
};

export type Contract = {
  _id: string;
  contractId: string;
  title: string;
  value?: string;
  currency?: string;
  billingModel?: string;
  startDate?: string;
  endDate?: string;
  status: "draft" | "active" | "expired" | "terminated";
  fileUrl?: string;
};

export type CustomFieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "dropdown" | "user" | "checkbox";
  options?: string[];
  required?: boolean;
};

export type Team = { _id: string; name: string; department?: string; leadId?: Ref; memberIds?: Ref[] };

export type ProjectType = "product" | "service";

export type Progress = { total: number; done: number; overdue: number; blocked: number; percent: number };

export type Project = {
  _id: string;
  name: string;
  code: string;
  description?: string;
  type: ProjectType;
  status: string;
  priority?: string;
  workspaceId: string;
  clientId?: string;
  ownerId?: string;
  projectManagerId?: string;
  startDate?: string;
  dueDate?: string;
  restricted?: boolean;
  clientReports?: boolean;
  clientName?: string;
  clientReportSentAt?: string;
  wipLimits?: Record<string, number>;
  health?: { status: string; reason?: string; updatedAt?: string };
  productDetails?: { productLine?: string; releaseVersion?: string; targetQuarter?: string; releaseCadence?: string; roadmap?: { title: string; description?: string; quarter?: string; status?: string }[] };
  serviceDetails?: { sowId?: string; contractValue?: unknown; currency?: string; billingModel?: string; budgetHours?: number; budgetAmount?: unknown; rateCardId?: string };
  summary?: { milestones: number; openItems: number; overdueItems: number };
  customFields?: Record<string, unknown>;
  customFieldDefs?: CustomFieldDef[];
  createdAt?: string;
};

export type WorkItem = {
  _id: string;
  recurrence?: { frequency: "daily" | "weekly" | "monthly"; interval?: number; until?: string } | null;
  key: string;
  title: string;
  description?: string;
  type: string;
  status: string;
  priority?: string;
  projectId: string;
  clientId?: string;
  parentId?: string | null;
  assigneeId?: Ref | string | null;
  reporterId?: string;
  startDate?: string | null;
  dueDate?: string | null;
  estimateHours?: number;
  storyPoints?: number;
  acceptanceCriteria?: { _id: string; text: string; done: boolean }[];
  checklist?: { _id: string; text: string; done: boolean }[];
  sprintId?: string | null;
  releaseId?: string | null;
  milestoneId?: string | null;
  labels?: string[];
  billable?: boolean;
  visibility?: "internal" | "shared";
  severity?: string;
  blockedReason?: string;
  blockedByUserId?: string;
  blockedByEmail?: string;
  blockedByName?: string;
  clientEmail?: string;
  clientDeliverableNote?: string;
  deliverableAttachmentId?: string;
  needsReassignment?: boolean;
  project?: string;
  projectCode?: string;
  overdue?: boolean;
  children?: { _id?: string; key: string; title: string; type: string; status: string; assigneeId?: string; dueDate?: string }[];
  progress?: { children: number | null; checklist: number | null };
  timeLoggedHours?: number;
  dependencies?: { _id: string; type: string; dependsOnWorkItemId: { _id: string; key: string; title: string; status: string } }[];
  dependents?: { _id: string; type: string; workItemId: { _id: string; key: string; title: string; status: string } }[];
  createdAt?: string;
  updatedAt?: string;
};

export type Sprint = {
  _id: string;
  name: string;
  goal?: string;
  startDate: string;
  endDate: string;
  status: "planned" | "active" | "completed";
  points?: { total: number; done: number; count: number };
};

export type Milestone = {
  _id: string;
  name: string;
  description?: string;
  kind: "phase" | "milestone";
  status: string;
  phaseId?: string;
  ownerId?: string;
  dueDate?: string;
  startDate?: string;
  isBillingMilestone?: boolean;
  billingAmount?: unknown;
  billingStatus?: string;
  completion?: number;
  itemCount?: number;
};

export type Release = {
  _id: string;
  name: string;
  version: string;
  description?: string;
  releaseDate?: string;
  status: string;
};

export type Comment = {
  _id: string;
  content: string;
  authorId: Ref;
  visibility: "internal" | "shared";
  reactions?: { emoji: string; userIds: string[] }[];
  editedAt?: string;
  createdAt: string;
};

export type Notification = {
  _id: string;
  type: string;
  title: string;
  message?: string;
  entityType?: string;
  entityId?: string;
  projectId?: string;
  isRead: boolean;
  deletedAt?: string | null;
  createdAt: string;
};

export type TimeLog = {
  _id: string;
  workItemId: { _id: string; key: string; title: string } | string;
  projectId: { _id: string; code: string; name: string } | string;
  userId?: Ref | string;
  hours: number;
  billable?: boolean;
  description?: string;
  date: string;
  status: "draft" | "submitted" | "approved" | "rejected";
  rejectionReason?: string;
};

export type Timesheet = {
  _id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  submittedAt?: string;
  logs?: TimeLog[];
  totalHours?: number;
  history?: { action: string; reason?: string; at: string }[];
};

export type Risk = {
  _id: string;
  title: string;
  description?: string;
  severity: string;
  probability: string;
  status: string;
  mitigation?: string;
  ownerId?: Ref;
  dueDate?: string;
  score?: number;
};

export type Issue = {
  _id: string;
  title: string;
  description?: string;
  severity: string;
  status: string;
  resolution?: string;
  ownerId?: Ref;
  assigneeId?: Ref;
  dueDate?: string;
};

export type ChangeRequest = {
  _id: string;
  number: string;
  title: string;
  description?: string;
  status: string;
  scopeImpact?: string;
  hoursImpact?: number;
  estimatedCost?: string;
  newEndDate?: string;
  rejectionReason?: string;
  createdAt: string;
};

export type Attachment = {
  _id: string;
  fileName: string;
  fileType?: string;
  size: number;
  version: number;
  versionGroupId?: string;
  versionCount?: number;
  isLatest?: boolean;
  visibility: string;
  uploadedBy?: Ref;
  createdAt: string;
};

export type AuditEvent = {
  _id: string;
  actorId?: Ref | string;
  action: string;
  entityType?: string;
  entityId?: string;
  projectId?: string;
  ip?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
};

export type RateCard = {
  _id: string;
  name: string;
  currency: string;
  status: string;
  projectId?: string;
  entries?: { _id: string; userId?: string; designation?: string; billRate: string; costRate?: string; effectiveFrom: string; effectiveTo?: string }[];
  averageBillRate?: number;
  averageCostRate?: number;
  entryCount?: number;
  pendingChange?: { name?: string; entries: NonNullable<RateCard["entries"]>; requestedBy?: string; requestedAt?: string };
};

export type Template = {
  _id: string;
  name: string;
  description?: string;
  projectType: ProjectType;
  status: string;
  milestones?: { key: string; name: string; kind?: string; offsetDays?: number }[];
  workItems?: { key: string; type: string; title: string }[];
};

export type StatusReport = {
  _id: string;
  weekStart: string;
  summary?: string;
  visibility: string;
  status: "draft" | "published";
  publishedAt?: string;
  snapshot?: { progress?: Progress; completed?: unknown[]; upcoming?: unknown[]; overdue?: unknown[]; blocked?: unknown[]; risks?: unknown[]; milestones?: unknown[] };
};

export const WORK_ITEM_STATUSES = ["backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"];
export const PRIORITIES = ["critical", "high", "medium", "low"];
export const PRODUCT_ITEM_TYPES = ["epic", "user_story", "feature", "task", "subtask", "bug"];
export const SERVICE_ITEM_TYPES = ["deliverable", "task", "subtask", "bug", "client_request"];
export const PROJECT_STATUSES = ["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"];
export const HEALTH = ["on_track", "at_risk", "off_track", "completed", "delivered"];
export const BILLING_MODELS = ["fixed_price", "time_and_material", "retainer", "milestone_based"];
export const SCOPE_TYPES: ScopeType[] = ["organization", "workspace", "client", "project", "work_item"];

export function refName(value: unknown) {
  if (value && typeof value === "object" && "name" in value) return (value as Ref).name ?? "—";
  return "—";
}
