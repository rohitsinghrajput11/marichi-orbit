import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./import.controller.js";
import * as schema from "./import.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/templates/:kind", validate(schema.templateSchema, "params"), controller.template);
router.get("/export/:kind", validate(schema.exportSchema, "params"), controller.exportSheet);
router.post("/clients", validate(schema.importSchema), controller.importClients);
router.post("/projects", validate(schema.importSchema), controller.importProjects);
router.post("/users", validate(schema.importSchema), controller.importUsers);

export default router;
