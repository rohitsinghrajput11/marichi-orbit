import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { objectId, pageQuery, validate } from "../../middleware/validate.middleware.js";
import { listUsersSchema } from "../users/user.validation.js";
import { formatQuery } from "./export.js";
import * as controller from "./report.controller.js";

const router = Router();

export const portfolioSchema = z.object({
  workspaceId: objectId.optional(),
  clientId: objectId.optional(),
  type: z.enum(["product", "service"]).optional(),
  status: z.enum(["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"]).optional(),
  health: z.enum(["on_track", "at_risk", "off_track"]).optional(),
  ownerId: objectId.optional(),
  projectManagerId: objectId.optional(),
  groupBy: z.enum(["type", "status", "health"]).optional(),
});

export const rangeSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const workloadSchema = z.object({
  projectId: objectId.optional(),
  from: z.coerce.date().optional(),
  weeks: z.coerce.number().int().min(1).max(12).optional(),
});

export const statusReportSchema = z.object({
  summary: z.string().max(20000).optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  publish: z.boolean().optional(),
});

export const invoiceExportSchema = formatQuery.extend({
  clientId: objectId,
  from: z.coerce.date(),
  to: z.coerce.date(),
});

router.get("/reports/branding", requireAuth, controller.branding);
router.get("/reports/dashboard", requireAuth, controller.dashboard);
router.get("/reports/portfolio", requireAuth, validate(portfolioSchema, "query"), controller.portfolio);
router.get("/reports/portfolio/export", requireAuth, validate(portfolioSchema.extend(formatQuery.shape), "query"), controller.exportPortfolio);
router.get("/reports/time-logs/export", requireAuth, validate(rangeSchema.extend(formatQuery.shape), "query"), controller.exportAllTimeLogs);
router.get("/reports/my-work/export", requireAuth, validate(formatQuery, "query"), controller.exportMyWork);
router.get("/reports/users/export", requireAuth, validate(listUsersSchema.omit({ page: true, limit: true }).extend(formatQuery.shape), "query"), controller.exportUsers);
router.get("/reports/invoice-export", requireAuth, validate(invoiceExportSchema, "query"), controller.exportInvoice);
router.get("/reports/workload", requireAuth, validate(workloadSchema, "query"), controller.workload);
router.get("/reports/projects/:projectId/summary", requireAuth, controller.projectSummary);
router.get("/reports/projects/:projectId/timeline", requireAuth, controller.timeline);
router.get("/reports/projects/:projectId/calendar", requireAuth, validate(rangeSchema, "query"), controller.calendar);
router.get("/reports/projects/:projectId/cumulative-flow", requireAuth, validate(z.object({ days: z.coerce.number().int().min(1).max(90).optional() }), "query"), controller.cumulativeFlow);
router.get("/reports/projects/:projectId/work-items/export", requireAuth, validate(formatQuery, "query"), controller.exportWorkItems);
router.get("/reports/projects/:projectId/time-logs/export", requireAuth, validate(rangeSchema.extend(formatQuery.shape), "query"), controller.exportTimeLogs);
router.get("/reports/projects/:projectId/milestones/export", requireAuth, validate(formatQuery, "query"), controller.exportMilestones);
router.get("/reports/projects/:projectId/financials/export", requireAuth, validate(formatQuery, "query"), controller.exportFinancials);
router.get("/projects/:projectId/activity", requireAuth, validate(pageQuery, "query"), controller.projectActivity);
router.get("/projects/:projectId/status-reports", requireAuth, controller.listStatusReports);
router.post("/projects/:projectId/status-reports", requireAuth, controller.generateStatusReport);
router.get("/status-reports/:reportId", requireAuth, controller.getStatusReport);
router.patch("/status-reports/:reportId", requireAuth, validate(statusReportSchema), controller.updateStatusReport);
router.get("/search", requireAuth, validate(z.object({ q: z.string().min(2).max(100) }), "query"), controller.search);

export default router;
