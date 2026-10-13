import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./risk.controller.js";
import * as schema from "./risk.validation.js";

const router = Router();

router.get("/projects/:projectId/risks", requireAuth, validate(schema.listRisksSchema, "query"), controller.listRisks);
router.post("/projects/:projectId/risks", requireAuth, validate(schema.createRiskSchema), controller.createRisk);
router.patch("/risks/:riskId", requireAuth, validate(schema.updateRiskSchema), controller.updateRisk);
router.delete("/risks/:riskId", requireAuth, controller.deleteRisk);

export default router;
