import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { pageQuery, validate } from "../../middleware/validate.middleware.js";
import * as controller from "./notification.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(pageQuery.extend({ unread: z.stringbool().optional() }), "query"), controller.listNotifications);
router.post("/read-all", controller.markAllRead);
router.post("/:notificationId/read", controller.markRead);

export default router;
