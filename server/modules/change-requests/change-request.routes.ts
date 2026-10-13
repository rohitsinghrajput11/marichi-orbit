import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./change-request.controller.js";
import * as schema from "./change-request.validation.js";

const router = Router();

router.get("/projects/:projectId/change-requests", requireAuth, validate(schema.listSchema, "query"), controller.list);
router.post("/projects/:projectId/change-requests", requireAuth, validate(schema.createSchema), controller.create);
router.get("/change-requests/:changeRequestId", requireAuth, controller.get);
router.post("/change-requests/:changeRequestId/assess", requireAuth, validate(schema.assessSchema), controller.assess);
router.post("/change-requests/:changeRequestId/internal-decision", requireAuth, validate(schema.decisionSchema), controller.internalDecision);
router.post("/change-requests/:changeRequestId/client-decision", requireAuth, validate(schema.decisionSchema), controller.clientDecision);
router.post("/change-requests/:changeRequestId/withdraw", requireAuth, controller.withdraw);

export default router;
