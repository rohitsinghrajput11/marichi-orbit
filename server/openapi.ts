import { z, type ZodType } from "zod";
import * as AttachmentsValidation from "./modules/attachments/attachment.validation.js";
import * as AuditRoutes from "./modules/audit/audit.routes.js";
import * as AuthValidation from "./modules/auth/auth.validation.js";
import * as ChangeRequestsValidation from "./modules/change-requests/change-request.validation.js";
import * as ClientsValidation from "./modules/clients/client.validation.js";
import * as CommentsValidation from "./modules/comments/comment.validation.js";
import * as DeliverablesValidation from "./modules/deliverables/deliverable.validation.js";
import * as FinanceRoutes from "./modules/finance/finance.routes.js";
import * as IssuesValidation from "./modules/issues/issue.validation.js";
import * as MilestonesValidation from "./modules/milestones/milestone.validation.js";
import * as OrganizationsValidation from "./modules/organizations/organization.validation.js";
import * as ProjectsValidation from "./modules/projects/project.validation.js";
import * as RateCardsValidation from "./modules/rate-cards/rate-card.validation.js";
import * as ReleasesValidation from "./modules/releases/release.validation.js";
import * as ReportsRoutes from "./modules/reports/report.routes.js";
import * as RisksValidation from "./modules/risks/risk.validation.js";
import * as RolesValidation from "./modules/roles/roles.validation.js";
import * as SprintsValidation from "./modules/sprints/sprint.validation.js";
import * as TeamsValidation from "./modules/teams/team.validation.js";
import * as TemplatesValidation from "./modules/templates/template.validation.js";
import * as TimeLogsValidation from "./modules/time-logs/time-log.validation.js";
import * as TimesheetsValidation from "./modules/timesheets/timesheet.validation.js";
import * as UsersValidation from "./modules/users/user.validation.js";
import * as WorkItemsValidation from "./modules/work-items/work-item.validation.js";
import * as WorkspacesValidation from "./modules/workspaces/workspace.validation.js";

type Route = [method: string, path: string, tag: string, schema: ZodType | null, location: string, auth: boolean];

const routes: Route[] = [
  ["get", "/attachments", "Attachments", AttachmentsValidation.listSchema, "query", true],
  ["post", "/attachments", "Attachments", AttachmentsValidation.uploadSchema, "body", true],
  ["get", "/attachments/:attachmentId/download", "Attachments", null, "", true],
  ["get", "/attachments/:attachmentId/versions", "Attachments", null, "", true],
  ["delete", "/attachments/:attachmentId", "Attachments", null, "", true],
  ["get", "/audit-events", "Audit", AuditRoutes.querySchema, "query", true],
  ["get", "/audit-events/export", "Audit", AuditRoutes.querySchema, "query", true],
  ["post", "/auth/login", "Auth", AuthValidation.loginSchema, "body", false],
  ["post", "/auth/mfa/verify", "Auth", AuthValidation.mfaVerifySchema, "body", false],
  ["post", "/auth/mfa/setup", "Auth", AuthValidation.mfaSetupSchema, "body", false],
  ["post", "/auth/mfa/enable", "Auth", AuthValidation.mfaEnableSchema, "body", false],
  ["post", "/auth/me/mfa/setup", "Auth", null, "", true],
  ["post", "/auth/me/mfa/enable", "Auth", AuthValidation.mfaEnableSchema, "body", true],
  ["post", "/auth/me/mfa/disable", "Auth", AuthValidation.mfaDisableSchema, "body", true],
  ["post", "/auth/refresh", "Auth", AuthValidation.refreshSchema, "body", false],
  ["post", "/auth/logout", "Auth", null, "", true],
  ["post", "/auth/logout-all", "Auth", null, "", true],
  ["post", "/auth/forgot-password", "Auth", AuthValidation.forgotPasswordSchema, "body", false],
  ["post", "/auth/reset-password", "Auth", AuthValidation.resetPasswordSchema, "body", false],
  ["post", "/auth/change-password", "Auth", AuthValidation.changePasswordSchema, "body", true],
  ["post", "/auth/accept-invitation", "Auth", AuthValidation.acceptInvitationSchema, "body", false],
  ["get", "/auth/me", "Auth", null, "", true],
  ["get", "/auth/sso/:provider", "Auth", null, "", false],
  ["get", "/projects/:projectId/change-requests", "Change Requests", ChangeRequestsValidation.listSchema, "query", true],
  ["post", "/projects/:projectId/change-requests", "Change Requests", ChangeRequestsValidation.createSchema, "body", true],
  ["get", "/change-requests/:changeRequestId", "Change Requests", null, "", true],
  ["post", "/change-requests/:changeRequestId/assess", "Change Requests", ChangeRequestsValidation.assessSchema, "body", true],
  ["post", "/change-requests/:changeRequestId/internal-decision", "Change Requests", ChangeRequestsValidation.decisionSchema, "body", true],
  ["post", "/change-requests/:changeRequestId/client-decision", "Change Requests", ChangeRequestsValidation.decisionSchema, "body", true],
  ["post", "/change-requests/:changeRequestId/withdraw", "Change Requests", null, "", true],
  ["get", "/clients", "Clients", ClientsValidation.listClientsSchema, "query", true],
  ["post", "/clients", "Clients", ClientsValidation.createClientSchema, "body", true],
  ["get", "/clients/:clientId", "Clients", null, "", true],
  ["patch", "/clients/:clientId", "Clients", ClientsValidation.updateClientSchema, "body", true],
  ["post", "/clients/:clientId/deactivate", "Clients", null, "", true],
  ["get", "/work-items/:workItemId/comments", "Comments", null, "", true],
  ["post", "/work-items/:workItemId/comments", "Comments", CommentsValidation.createCommentSchema, "body", true],
  ["patch", "/comments/:commentId", "Comments", CommentsValidation.updateCommentSchema, "body", true],
  ["delete", "/comments/:commentId", "Comments", null, "", true],
  ["post", "/comments/:commentId/reactions", "Comments", CommentsValidation.reactionSchema, "body", true],
  ["get", "/deliverables/pending", "Deliverables", null, "", true],
  ["post", "/deliverables/:deliverableId/submit", "Deliverables", DeliverablesValidation.submitSchema, "body", true],
  ["post", "/deliverables/:deliverableId/decision", "Deliverables", DeliverablesValidation.decisionSchema, "body", true],
  ["get", "/deliverables/:deliverableId/reviews", "Deliverables", null, "", true],
  ["get", "/projects/:projectId/budget", "Finance", null, "", true],
  ["get", "/finance/utilization", "Finance", FinanceRoutes.periodSchema, "query", true],
  ["get", "/finance/billable-summary", "Finance", FinanceRoutes.periodSchema, "query", true],
  ["get", "/finance/invoice-export", "Finance", FinanceRoutes.invoiceSchema, "query", true],
  ["get", "/projects/:projectId/issues", "Issues", IssuesValidation.listIssuesSchema, "query", true],
  ["post", "/projects/:projectId/issues", "Issues", IssuesValidation.createIssueSchema, "body", true],
  ["patch", "/issues/:issueId", "Issues", IssuesValidation.updateIssueSchema, "body", true],
  ["delete", "/issues/:issueId", "Issues", null, "", true],
  ["get", "/projects/:projectId/milestones", "Milestones", null, "", true],
  ["post", "/projects/:projectId/milestones", "Milestones", MilestonesValidation.createMilestoneSchema, "body", true],
  ["patch", "/milestones/:milestoneId", "Milestones", MilestonesValidation.updateMilestoneSchema, "body", true],
  ["delete", "/milestones/:milestoneId", "Milestones", null, "", true],
  ["post", "/milestones/:milestoneId/mark-invoiced", "Milestones", null, "", true],
  ["get", "/notifications", "Notifications", null, "", true],
  ["post", "/notifications/read-all", "Notifications", null, "", true],
  ["post", "/notifications/:notificationId/read", "Notifications", null, "", true],
  ["get", "/organizations/current", "Organizations", null, "", true],
  ["patch", "/organizations/current", "Organizations", OrganizationsValidation.updateOrganizationSchema, "body", true],
  ["get", "/projects", "Projects", ProjectsValidation.listProjectsSchema, "query", true],
  ["post", "/projects", "Projects", ProjectsValidation.createProjectSchema, "body", true],
  ["get", "/projects/:projectId", "Projects", null, "", true],
  ["patch", "/projects/:projectId", "Projects", ProjectsValidation.updateProjectSchema, "body", true],
  ["delete", "/projects/:projectId", "Projects", null, "", true],
  ["post", "/projects/:projectId/change-type", "Projects", ProjectsValidation.changeTypeSchema, "body", true],
  ["post", "/projects/:projectId/archive", "Projects", null, "", true],
  ["post", "/projects/:projectId/unarchive", "Projects", null, "", true],
  ["post", "/projects/:projectId/clone", "Projects", ProjectsValidation.cloneProjectSchema, "body", true],
  ["get", "/projects/:projectId/members", "Projects", null, "", true],
  ["post", "/projects/:projectId/members", "Projects", ProjectsValidation.addMemberSchema, "body", true],
  ["delete", "/projects/:projectId/members/:bindingId", "Projects", null, "", true],
  ["get", "/rate-cards", "Rate Cards", RateCardsValidation.listRateCardsSchema, "query", true],
  ["post", "/rate-cards", "Rate Cards", RateCardsValidation.createRateCardSchema, "body", true],
  ["get", "/rate-cards/:rateCardId", "Rate Cards", null, "", true],
  ["patch", "/rate-cards/:rateCardId", "Rate Cards", RateCardsValidation.updateRateCardSchema, "body", true],
  ["post", "/rate-cards/:rateCardId/approve", "Rate Cards", null, "", true],
  ["post", "/rate-cards/:rateCardId/retire", "Rate Cards", null, "", true],
  ["get", "/projects/:projectId/releases", "Releases", null, "", true],
  ["post", "/projects/:projectId/releases", "Releases", ReleasesValidation.createReleaseSchema, "body", true],
  ["patch", "/releases/:releaseId", "Releases", ReleasesValidation.updateReleaseSchema, "body", true],
  ["get", "/releases/:releaseId/readiness", "Releases", null, "", true],
  ["post", "/releases/:releaseId/approve", "Releases", null, "", true],
  ["post", "/releases/:releaseId/ship", "Releases", null, "", true],
  ["get", "/reports/dashboard", "Reports", null, "", true],
  ["get", "/reports/portfolio", "Reports", ReportsRoutes.portfolioSchema, "query", true],
  ["get", "/reports/portfolio/export", "Reports", ReportsRoutes.portfolioSchema, "query", true],
  ["get", "/reports/workload", "Reports", ReportsRoutes.workloadSchema, "query", true],
  ["get", "/reports/projects/:projectId/summary", "Reports", null, "", true],
  ["get", "/reports/projects/:projectId/timeline", "Reports", null, "", true],
  ["get", "/reports/projects/:projectId/calendar", "Reports", ReportsRoutes.rangeSchema, "query", true],
  ["get", "/reports/projects/:projectId/cumulative-flow", "Reports", null, "", true],
  ["get", "/reports/projects/:projectId/work-items/export", "Reports", null, "", true],
  ["get", "/reports/projects/:projectId/time-logs/export", "Reports", ReportsRoutes.rangeSchema, "query", true],
  ["get", "/projects/:projectId/status-reports", "Reports", null, "", true],
  ["post", "/projects/:projectId/status-reports", "Reports", null, "", true],
  ["get", "/status-reports/:reportId", "Reports", null, "", true],
  ["patch", "/status-reports/:reportId", "Reports", ReportsRoutes.statusReportSchema, "body", true],
  ["get", "/search", "Reports", null, "", true],
  ["get", "/projects/:projectId/risks", "Risks", RisksValidation.listRisksSchema, "query", true],
  ["post", "/projects/:projectId/risks", "Risks", RisksValidation.createRiskSchema, "body", true],
  ["patch", "/risks/:riskId", "Risks", RisksValidation.updateRiskSchema, "body", true],
  ["delete", "/risks/:riskId", "Risks", null, "", true],
  ["get", "/admin/roles", "Roles", null, "", true],
  ["post", "/admin/roles", "Roles", RolesValidation.createRoleSchema, "body", true],
  ["get", "/admin/roles/:roleId", "Roles", null, "", true],
  ["patch", "/admin/roles/:roleId", "Roles", RolesValidation.updateRoleSchema, "body", true],
  ["post", "/admin/roles/:roleId/approve", "Roles", null, "", true],
  ["delete", "/admin/roles/:roleId", "Roles", null, "", true],
  ["get", "/admin/permissions", "Roles", null, "", true],
  ["get", "/admin/role-bindings", "Roles", RolesValidation.listBindingsSchema, "query", true],
  ["post", "/admin/role-bindings", "Roles", RolesValidation.grantBindingSchema, "body", true],
  ["post", "/admin/role-bindings/:bindingId/approve", "Roles", null, "", true],
  ["post", "/admin/role-bindings/:bindingId/revoke", "Roles", RolesValidation.revokeBindingSchema, "body", true],
  ["get", "/admin/field-policies", "Roles", null, "", true],
  ["get", "/admin/sod-rules", "Roles", null, "", true],
  ["get", "/admin/explain-access", "Roles", RolesValidation.explainSchema, "query", true],
  ["get", "/admin/my-permissions", "Roles", null, "", true],
  ["get", "/projects/:projectId/sprints", "Sprints", null, "", true],
  ["post", "/projects/:projectId/sprints", "Sprints", SprintsValidation.createSprintSchema, "body", true],
  ["get", "/projects/:projectId/velocity", "Sprints", null, "", true],
  ["patch", "/sprints/:sprintId", "Sprints", SprintsValidation.updateSprintSchema, "body", true],
  ["post", "/sprints/:sprintId/items", "Sprints", SprintsValidation.itemsSchema, "body", true],
  ["delete", "/sprints/:sprintId/items", "Sprints", SprintsValidation.itemsSchema, "body", true],
  ["post", "/sprints/:sprintId/start", "Sprints", null, "", true],
  ["post", "/sprints/:sprintId/close", "Sprints", SprintsValidation.closeSprintSchema, "body", true],
  ["get", "/sprints/:sprintId/board", "Sprints", null, "", true],
  ["get", "/sprints/:sprintId/burndown", "Sprints", null, "", true],
  ["get", "/teams", "Teams", null, "", true],
  ["post", "/teams", "Teams", TeamsValidation.createTeamSchema, "body", true],
  ["patch", "/teams/:teamId", "Teams", TeamsValidation.updateTeamSchema, "body", true],
  ["delete", "/teams/:teamId", "Teams", null, "", true],
  ["get", "/templates", "Templates", TemplatesValidation.listTemplatesSchema, "query", true],
  ["post", "/templates", "Templates", TemplatesValidation.createTemplateSchema, "body", true],
  ["post", "/templates/from-project", "Templates", TemplatesValidation.fromProjectSchema, "body", true],
  ["get", "/templates/:templateId", "Templates", null, "", true],
  ["patch", "/templates/:templateId", "Templates", TemplatesValidation.updateTemplateSchema, "body", true],
  ["get", "/time-logs", "Time Logs", TimeLogsValidation.listTimeLogsSchema, "query", true],
  ["post", "/time-logs", "Time Logs", TimeLogsValidation.createTimeLogSchema, "body", true],
  ["get", "/time-logs/summary", "Time Logs", TimeLogsValidation.listTimeLogsSchema, "query", true],
  ["get", "/time-logs/timer", "Time Logs", null, "", true],
  ["post", "/time-logs/timer/start", "Time Logs", TimeLogsValidation.startTimerSchema, "body", true],
  ["post", "/time-logs/timer/stop", "Time Logs", TimeLogsValidation.stopTimerSchema, "body", true],
  ["patch", "/time-logs/:timeLogId", "Time Logs", TimeLogsValidation.updateTimeLogSchema, "body", true],
  ["delete", "/time-logs/:timeLogId", "Time Logs", null, "", true],
  ["get", "/projects/:projectId/time-logs", "Time Logs", TimeLogsValidation.listTimeLogsSchema, "query", true],
  ["get", "/projects/:projectId/time-summary", "Time Logs", null, "", true],
  ["get", "/timesheets", "Timesheets", null, "", true],
  ["get", "/timesheets/current", "Timesheets", TimesheetsValidation.weekQuerySchema, "query", true],
  ["get", "/timesheets/approval-queue", "Timesheets", null, "", true],
  ["get", "/timesheets/:timesheetId", "Timesheets", null, "", true],
  ["post", "/timesheets/:timesheetId/submit", "Timesheets", null, "", true],
  ["post", "/timesheets/:timesheetId/approve", "Timesheets", TimesheetsValidation.approveSchema, "body", true],
  ["post", "/timesheets/:timesheetId/reject", "Timesheets", TimesheetsValidation.rejectSchema, "body", true],
  ["post", "/timesheets/:timesheetId/unlock", "Timesheets", TimesheetsValidation.unlockSchema, "body", true],
  ["get", "/users", "Users", UsersValidation.listUsersSchema, "query", true],
  ["post", "/users/invite", "Users", UsersValidation.inviteUserSchema, "body", true],
  ["post", "/users/invite/bulk", "Users", UsersValidation.bulkInviteSchema, "body", true],
  ["patch", "/users/me", "Users", UsersValidation.updateUserSchema, "body", true],
  ["get", "/users/:userId", "Users", null, "", true],
  ["patch", "/users/:userId", "Users", UsersValidation.updateUserSchema, "body", true],
  ["post", "/users/:userId/resend-invitation", "Users", null, "", true],
  ["post", "/users/:userId/suspend", "Users", UsersValidation.statusSchema, "body", true],
  ["post", "/users/:userId/activate", "Users", UsersValidation.statusSchema, "body", true],
  ["post", "/users/:userId/deactivate", "Users", UsersValidation.statusSchema, "body", true],
  ["post", "/users/:userId/revoke-sessions", "Users", null, "", true],
  ["get", "/projects/:projectId/work-items", "Work Items", WorkItemsValidation.listWorkItemsSchema, "query", true],
  ["post", "/projects/:projectId/work-items", "Work Items", WorkItemsValidation.createWorkItemSchema, "body", true],
  ["post", "/projects/:projectId/work-items/bulk", "Work Items", WorkItemsValidation.bulkCreateSchema, "body", true],
  ["patch", "/projects/:projectId/work-items/bulk", "Work Items", WorkItemsValidation.bulkUpdateSchema, "body", true],
  ["post", "/projects/:projectId/work-items/import", "Work Items", WorkItemsValidation.importSchema, "body", true],
  ["get", "/projects/:projectId/work-items/overdue", "Work Items", null, "", true],
  ["get", "/work-items/my-work", "Work Items", WorkItemsValidation.myWorkSchema, "query", true],
  ["get", "/work-items/overdue", "Work Items", null, "", true],
  ["get", "/work-items/:workItemId", "Work Items", null, "", true],
  ["patch", "/work-items/:workItemId", "Work Items", WorkItemsValidation.updateWorkItemSchema, "body", true],
  ["post", "/work-items/:workItemId/archive", "Work Items", null, "", true],
  ["post", "/work-items/:workItemId/restore", "Work Items", null, "", true],
  ["post", "/work-items/:workItemId/duplicate", "Work Items", null, "", true],
  ["post", "/work-items/:workItemId/move", "Work Items", WorkItemsValidation.moveSchema, "body", true],
  ["post", "/work-items/:workItemId/watch", "Work Items", WorkItemsValidation.watchSchema, "body", true],
  ["post", "/work-items/:workItemId/unwatch", "Work Items", WorkItemsValidation.watchSchema, "body", true],
  ["post", "/work-items/:workItemId/dependencies", "Work Items", WorkItemsValidation.dependencySchema, "body", true],
  ["delete", "/work-items/:workItemId/dependencies/:dependencyId", "Work Items", null, "", true],
  ["get", "/work-items/:workItemId/history", "Work Items", null, "", true],
  ["get", "/work-items/:workItemId/activity", "Work Items", null, "", true],
  ["post", "/work-items/:workItemId/convert", "Work Items", WorkItemsValidation.convertSchema, "body", true],
  ["get", "/workspaces", "Workspaces", WorkspacesValidation.listWorkspacesSchema, "query", true],
  ["post", "/workspaces", "Workspaces", WorkspacesValidation.createWorkspaceSchema, "body", true],
  ["get", "/workspaces/:workspaceId", "Workspaces", null, "", true],
  ["patch", "/workspaces/:workspaceId", "Workspaces", WorkspacesValidation.updateWorkspaceSchema, "body", true],
  ["post", "/workspaces/:workspaceId/archive", "Workspaces", null, "", true],
  ["post", "/workspaces/:workspaceId/restore", "Workspaces", null, "", true],
];

function jsonSchema(schema: ZodType) {
  return z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
}

function buildPaths() {
  const paths: Record<string, any> = {};
  for (const [method, path, tag, schema, location, auth] of routes) {
    const openApiPath = `/api/v1${path.replace(/:(\w+)/g, "{$1}")}`;
    const parameters: any[] = [...path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    const operation: any = {
      tags: [tag],
      summary: `${method.toUpperCase()} ${path}`,
      responses: {
        "200": { description: "Success" },
        "400": { description: "Validation failed" },
        "401": { description: "Authentication required" },
        "403": { description: "Missing permission" },
        "404": { description: "Not found or not visible to the caller" },
      },
    };
    if (!auth) operation.security = [];
    if (schema && location === "query") {
      const properties = (jsonSchema(schema) as any).properties ?? {};
      for (const [name, prop] of Object.entries(properties)) parameters.push({ name, in: "query", required: false, schema: prop });
    }
    if (schema && location === "body") {
      operation.requestBody = { required: true, content: { "application/json": { schema: jsonSchema(schema) } } };
    }
    if (path === "/attachments" && method === "post") {
      operation.requestBody = {
        required: true,
        content: { "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" }, ...((jsonSchema(schema!) as any).properties ?? {}) } } } },
      };
    }
    if (parameters.length) operation.parameters = parameters;
    paths[openApiPath] ??= {};
    paths[openApiPath][method] = operation;
  }
  return paths;
}

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Marichi Orbit API",
    version: "1.0.0",
    description: "Project management and operations platform for Marichi Labs. All endpoints enforce RBAC/ABAC on the server. Errors use { message } with HTTP status codes 400/401/403/404/409/422.",
  },
  servers: [{ url: "/" }],
  components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
  security: [{ bearerAuth: [] }],
  paths: buildPaths(),
};
