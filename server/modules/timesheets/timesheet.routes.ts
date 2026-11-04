import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./timesheet.controller.js";
import * as schema from "./timesheet.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", controller.listMine);
router.get("/current", validate(schema.weekQuerySchema, "query"), controller.getCurrent);
router.get("/approval-queue", controller.approvalQueue);
router.get("/unlockable", controller.unlockable);
router.get("/:timesheetId", controller.getTimesheet);
router.post("/:timesheetId/submit", controller.submit);
router.post("/:timesheetId/approve", validate(schema.approveSchema), controller.approve);
router.post("/:timesheetId/reject", validate(schema.rejectSchema), controller.reject);
router.post("/:timesheetId/unlock", validate(schema.unlockSchema), controller.unlock);

export default router;
