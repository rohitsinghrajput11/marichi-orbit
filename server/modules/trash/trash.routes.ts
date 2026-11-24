import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./trash.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(z.object({ projectId: z.string().regex(/^[a-f0-9]{24}$/i).optional(), days: z.coerce.number().int().min(1).max(365).optional() }), "query"), controller.list);
router.post("/comments/:commentId/restore", controller.restoreComment);
router.post("/attachments/:attachmentId/restore", controller.restoreAttachment);

export default router;
