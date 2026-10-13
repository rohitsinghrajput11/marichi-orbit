import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./release.controller.js";
import * as schema from "./release.validation.js";

const router = Router();

router.get("/projects/:projectId/releases", requireAuth, controller.listReleases);
router.post("/projects/:projectId/releases", requireAuth, validate(schema.createReleaseSchema), controller.createRelease);
router.patch("/releases/:releaseId", requireAuth, validate(schema.updateReleaseSchema), controller.updateRelease);
router.get("/releases/:releaseId/readiness", requireAuth, controller.getReadiness);
router.post("/releases/:releaseId/approve", requireAuth, controller.approveRelease);
router.post("/releases/:releaseId/ship", requireAuth, controller.shipRelease);

export default router;
