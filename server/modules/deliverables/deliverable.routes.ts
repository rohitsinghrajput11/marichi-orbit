import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./deliverable.controller.js";
import * as schema from "./deliverable.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/pending", controller.pending);
router.post("/:deliverableId/submit", validate(schema.submitSchema), controller.submit);
router.post("/:deliverableId/decision", validate(schema.decisionSchema), controller.decide);
router.get("/:deliverableId/reviews", controller.listReviews);

export default router;
