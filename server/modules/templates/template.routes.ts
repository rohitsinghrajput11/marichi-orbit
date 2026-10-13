import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./template.controller.js";
import * as schema from "./template.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listTemplatesSchema, "query"), controller.listTemplates);
router.post("/", validate(schema.createTemplateSchema), controller.createTemplate);
router.post("/from-project", validate(schema.fromProjectSchema), controller.createFromProject);
router.get("/:templateId", controller.getTemplate);
router.patch("/:templateId", validate(schema.updateTemplateSchema), controller.updateTemplate);

export default router;
