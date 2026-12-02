import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { pageQuery, validate } from "../../middleware/validate.middleware.js";
import * as controller from "./notification.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(pageQuery.extend({ unread: z.stringbool().optional() }), "query"), controller.listNotifications);
router.get("/trash", controller.listTrash);
router.post("/read-all", controller.markAllRead);
router.delete("/trash", controller.clearTrash);
router.post("/:notificationId/read", controller.markRead);
router.delete("/:notificationId", controller.softDelete);
router.post("/:notificationId/restore", controller.restoreFromTrash);

export default router;
