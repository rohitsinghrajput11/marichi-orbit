import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./leave.controller.js";
import * as schema from "./leave.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listLeaveSchema, "query"), controller.list);
router.get("/my-stats", controller.myStats);
router.post("/", validate(schema.requestLeaveSchema), controller.request);
router.post("/:leaveId/decision", validate(schema.decisionSchema), controller.decide);
router.post("/:leaveId/cancel", controller.cancel);

export default router;
