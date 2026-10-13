import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { objectId, validate } from "../../middleware/validate.middleware.js";
import * as controller from "./report.controller.js";

const router = Router();

export const portfolioSchema = z.object({
  workspaceId: objectId.optional(),
  clientId: objectId.optional(),
  type: z.enum(["product", "service"]).optional(),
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

router.get("/reports/dashboard", requireAuth, controller.dashboard);
router.get("/reports/portfolio", requireAuth, validate(portfolioSchema, "query"), controller.portfolio);
router.get("/reports/portfolio/export", requireAuth, validate(portfolioSchema, "query"), controller.exportPortfolio);
router.get("/reports/workload", requireAuth, validate(workloadSchema, "query"), controller.workload);
router.get("/reports/projects/:projectId/summary", requireAuth, controller.projectSummary);
router.get("/reports/projects/:projectId/timeline", requireAuth, controller.timeline);
router.get("/reports/projects/:projectId/calendar", requireAuth, validate(rangeSchema, "query"), controller.calendar);
router.get("/reports/projects/:projectId/cumulative-flow", requireAuth, validate(z.object({ days: z.coerce.number().int().min(1).max(90).optional() }), "query"), controller.cumulativeFlow);
router.get("/reports/projects/:projectId/work-items/export", requireAuth, controller.exportWorkItems);
router.get("/reports/projects/:projectId/time-logs/export", requireAuth, validate(rangeSchema, "query"), controller.exportTimeLogs);
router.get("/projects/:projectId/status-reports", requireAuth, controller.listStatusReports);
router.post("/projects/:projectId/status-reports", requireAuth, controller.generateStatusReport);
router.get("/status-reports/:reportId", requireAuth, controller.getStatusReport);
router.patch("/status-reports/:reportId", requireAuth, validate(statusReportSchema), controller.updateStatusReport);
router.get("/search", requireAuth, validate(z.object({ q: z.string().min(2).max(100) }), "query"), controller.search);

export default router;
