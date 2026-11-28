import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./task-template.controller.js";
import * as schema from "./task-template.validation.js";

const router = Router();

router.get("/task-templates", requireAuth, validate(schema.listSchema, "query"), controller.list);
router.post("/task-templates", requireAuth, validate(schema.createSchema), controller.create);
router.post("/task-templates/from-items", requireAuth, validate(schema.fromItemsSchema), controller.fromItems);
router.patch("/task-templates/:templateId", requireAuth, validate(schema.updateSchema), controller.update);
router.delete("/task-templates/:templateId", requireAuth, controller.remove);
router.post("/projects/:projectId/task-templates/:templateId/apply", requireAuth, validate(schema.applySchema), controller.apply);

export default router;
