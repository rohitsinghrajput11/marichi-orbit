import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./organization.controller.js";
import { updateOrganizationSchema } from "./organization.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/current", controller.getOrganization);
router.patch("/current", validate(updateOrganizationSchema), controller.updateOrganization);
router.post("/current/chat-test", controller.testChat);

export default router;
