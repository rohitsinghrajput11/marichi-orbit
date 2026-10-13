import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./milestone.controller.js";
import * as schema from "./milestone.validation.js";

const router = Router();

router.get("/projects/:projectId/milestones", requireAuth, controller.listMilestones);
router.post("/projects/:projectId/milestones", requireAuth, validate(schema.createMilestoneSchema), controller.createMilestone);
router.patch("/milestones/:milestoneId", requireAuth, validate(schema.updateMilestoneSchema), controller.updateMilestone);
router.delete("/milestones/:milestoneId", requireAuth, controller.deleteMilestone);
router.post("/milestones/:milestoneId/mark-invoiced", requireAuth, controller.markInvoiced);

export default router;
