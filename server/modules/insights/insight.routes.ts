import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./insight.controller.js";

const router = Router();

router.get("/insights/workload", requireAuth, validate(z.object({ weeks: z.coerce.number().int().min(1).max(12).optional() }), "query"), controller.workload);
router.get("/insights/profitability", requireAuth, validate(z.object({ status: z.enum(["planned", "active", "on_hold", "completed"]).optional() }), "query"), controller.profitability);
router.get("/insights/activity", requireAuth, validate(z.object({ days: z.coerce.number().int().min(1).max(90).optional() }), "query"), controller.activity);
router.get("/projects/:projectId/health-check", requireAuth, controller.healthCheck);

export default router;
