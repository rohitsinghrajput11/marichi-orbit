import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import rateLimit from "express-rate-limit";
import { health, requestContext, securityHeaders } from "./middleware/observability.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import attachmentRoutes from "./modules/attachments/attachment.routes.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import changeRequestRoutes from "./modules/change-requests/change-request.routes.js";
import clientRoutes from "./modules/clients/client.routes.js";
import clientUpdateRoutes, { publicRoutes } from "./modules/client-updates/client-update.routes.js";
import approvalRuleRoutes from "./modules/approval-rules/approval-rule.routes.js";
import bookingRoutes from "./modules/bookings/booking.routes.js";
import expenseRoutes from "./modules/expenses/expense.routes.js";
import proposalRoutes, { publicProposalRoutes } from "./modules/proposals/proposal.routes.js";
import calendarRoutes, { publicCalendarRoutes } from "./modules/calendar/calendar.routes.js";
import commentRoutes from "./modules/comments/comment.routes.js";
import inboundEmailRoutes from "./modules/inbound-email/inbound-email.routes.js";
import leaveRoutes from "./modules/leave/leave.routes.js";
import portalRoutes from "./modules/portal/portal.routes.js";
import pushRoutes from "./modules/push/push.routes.js";
import quickAddRoutes from "./modules/quick-add/quick-add.routes.js";
import taskTemplateRoutes from "./modules/task-templates/task-template.routes.js";
import trashRoutes from "./modules/trash/trash.routes.js";
import deliverableRoutes from "./modules/deliverables/deliverable.routes.js";
import financeRoutes from "./modules/finance/finance.routes.js";
import importRoutes from "./modules/imports/import.routes.js";
import insightRoutes from "./modules/insights/insight.routes.js";
import invoiceRoutes from "./modules/invoices/invoice.routes.js";
import issueRoutes from "./modules/issues/issue.routes.js";
import milestoneRoutes from "./modules/milestones/milestone.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import organizationRoutes from "./modules/organizations/organization.routes.js";
import projectRoutes from "./modules/projects/project.routes.js";
import rateCardRoutes from "./modules/rate-cards/rate-card.routes.js";
import releaseRoutes from "./modules/releases/release.routes.js";
import reportRoutes from "./modules/reports/report.routes.js";
import riskRoutes from "./modules/risks/risk.routes.js";
import rolesRoutes from "./modules/roles/roles.routes.js";
import savedViewRoutes from "./modules/saved-views/saved-view.routes.js";
import sprintRoutes from "./modules/sprints/sprint.routes.js";
import teamRoutes from "./modules/teams/team.routes.js";
import templateRoutes from "./modules/templates/template.routes.js";
import timeLogRoutes from "./modules/time-logs/time-log.routes.js";
import timesheetRoutes from "./modules/timesheets/timesheet.routes.js";
import userRoutes from "./modules/users/user.routes.js";
import workItemRoutes, { projectWorkItemRoutes } from "./modules/work-items/work-item.routes.js";
import workspaceRoutes from "./modules/workspaces/workspace.routes.js";
import { openApiSpec } from "./openapi.js";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.use(requestContext);
app.use(securityHeaders);
app.use(cors({ origin: process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : false, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/", (_req, res) => {
  res.json({ status: "ok" });
});
app.get("/api/v1/health", health);
app.use("/api/v1", rateLimit({ windowMs: 60 * 1000, limit: Number(process.env.API_RATE_LIMIT ?? 1200), standardHeaders: true, legacyHeaders: false, message: { message: "Too many requests. Please slow down and try again in a minute." } }));
app.get("/api/v1/openapi.json", (_req, res) => {
  res.json(openApiSpec);
});
app.get("/api/v1/docs", (_req, res) => {
  res.send(`<!doctype html><html><head><title>Marichi Orbit API</title><meta charset="utf-8"/>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css"/></head>
<body><div id="ui"></div><script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: "/api/v1/openapi.json", dom_id: "#ui" });</script></body></html>`);
});

const api = "/api/v1";

app.use(`${api}/auth`, authRoutes);
app.use(`${api}/public`, publicRoutes);
app.use(`${api}/public`, publicCalendarRoutes);
app.use(`${api}/public`, inboundEmailRoutes);
app.use(`${api}/public`, publicProposalRoutes);
app.use(`${api}/leave`, leaveRoutes);
app.use(`${api}/push`, pushRoutes);
app.use(`${api}/portal`, portalRoutes);
app.use(`${api}/trash`, trashRoutes);
app.use(`${api}/bookings`, bookingRoutes);
app.use(`${api}/approval-rules`, approvalRuleRoutes);
app.use(`${api}/quick-add`, quickAddRoutes);
app.use(`${api}/proposals`, proposalRoutes);
app.use(`${api}/admin`, rolesRoutes);
app.use(`${api}/organizations`, organizationRoutes);
app.use(`${api}/users`, userRoutes);
app.use(`${api}/teams`, teamRoutes);
app.use(`${api}/workspaces`, workspaceRoutes);
app.use(`${api}/imports`, importRoutes);
app.use(`${api}/clients`, clientRoutes);
app.use(`${api}/templates`, templateRoutes);
app.use(`${api}/projects/:projectId/work-items`, projectWorkItemRoutes);
app.use(`${api}/projects`, projectRoutes);
app.use(`${api}/work-items`, workItemRoutes);
app.use(`${api}/attachments`, attachmentRoutes);
app.use(`${api}/notifications`, notificationRoutes);
app.use(`${api}/timesheets`, timesheetRoutes);
app.use(`${api}/rate-cards`, rateCardRoutes);
app.use(`${api}/deliverables`, deliverableRoutes);
app.use(`${api}/audit-events`, auditRoutes);
app.use(`${api}/saved-views`, savedViewRoutes);
app.use(api, clientUpdateRoutes);
app.use(api, invoiceRoutes);
app.use(api, calendarRoutes);
app.use(api, expenseRoutes);
app.use(api, taskTemplateRoutes);
app.use(api, insightRoutes);
app.use(api, commentRoutes);
app.use(api, milestoneRoutes);
app.use(api, sprintRoutes);
app.use(api, releaseRoutes);
app.use(api, timeLogRoutes);
app.use(api, financeRoutes);
app.use(api, changeRequestRoutes);
app.use(api, riskRoutes);
app.use(api, issueRoutes);
app.use(api, reportRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
