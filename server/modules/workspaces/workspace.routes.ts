import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./workspace.controller.js";
import * as schema from "./workspace.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listWorkspacesSchema, "query"), controller.listWorkspaces);
router.post("/", validate(schema.createWorkspaceSchema), controller.createWorkspace);
router.get("/:workspaceId", controller.getWorkspace);
router.patch("/:workspaceId", validate(schema.updateWorkspaceSchema), controller.updateWorkspace);
router.post("/:workspaceId/archive", controller.archiveWorkspace);
router.post("/:workspaceId/restore", controller.restoreWorkspace);

export default router;
