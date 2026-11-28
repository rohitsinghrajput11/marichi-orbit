import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./invoice.controller.js";
import * as schema from "./invoice.validation.js";

const router = Router();

router.get("/projects/:projectId/billable-milestones", requireAuth, controller.billableMilestones);
router.get("/projects/:projectId/billable-expenses", requireAuth, controller.billableExpenses);
router.get("/invoices", requireAuth, validate(schema.listSchema, "query"), controller.list);
router.post("/invoices/from-milestones", requireAuth, validate(schema.fromMilestonesSchema), controller.fromMilestones);
router.post("/invoices/from-hours", requireAuth, validate(schema.fromHoursSchema), controller.fromHours);
router.get("/invoices/:invoiceId", requireAuth, controller.get);
router.get("/invoices/:invoiceId/pdf", requireAuth, controller.pdf);
router.post("/invoices/:invoiceId/approve", requireAuth, controller.approve);
router.post("/invoices/:invoiceId/status", requireAuth, validate(schema.statusSchema), controller.setStatus);
router.post("/invoices/:invoiceId/email", requireAuth, validate(schema.emailSchema), controller.email);

export default router;
