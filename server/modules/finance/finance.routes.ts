import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { objectId, validate } from "../../middleware/validate.middleware.js";
import * as controller from "./finance.controller.js";

const router = Router();

export const periodSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  workspaceId: objectId.optional(),
});

export const invoiceSchema = z.object({
  clientId: objectId,
  from: z.coerce.date(),
  to: z.coerce.date(),
  format: z.enum(["csv", "json"]).default("csv"),
});

router.get("/projects/:projectId/budget", requireAuth, controller.getProjectBudget);
router.get("/finance/utilization", requireAuth, validate(periodSchema, "query"), controller.utilization);
router.get("/finance/billable-summary", requireAuth, validate(periodSchema, "query"), controller.billableSummary);
router.get("/finance/invoice-export", requireAuth, validate(invoiceSchema, "query"), controller.invoiceExport);

export default router;
