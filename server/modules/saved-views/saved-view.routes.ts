import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./saved-view.controller.js";
import * as schema from "./saved-view.validation.js";

const router = Router();

router.use(requireAuth);
router.get("/", validate(schema.listSavedViewsSchema, "query"), controller.listSavedViews);
router.post("/", validate(schema.createSavedViewSchema), controller.createSavedView);
router.patch("/:viewId", validate(schema.updateSavedViewSchema), controller.updateSavedView);
router.delete("/:viewId", controller.deleteSavedView);

export default router;
