import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import * as controller from "./calendar.controller.js";

export const publicCalendarRoutes = Router();

publicCalendarRoutes.get("/calendar/:token", controller.feed);

const router = Router();

router.get("/me/calendar", requireAuth, controller.status);
router.post("/me/calendar", requireAuth, controller.create);
router.delete("/me/calendar", requireAuth, controller.revoke);

export default router;
