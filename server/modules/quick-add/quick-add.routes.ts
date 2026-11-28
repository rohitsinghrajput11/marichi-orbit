import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./quick-add.controller.js";

const schema = z.object({ text: z.string().min(1).max(500), projectId: z.string().regex(/^[a-f0-9]{24}$/i).optional() });

const router = Router();

router.post("/preview", requireAuth, validate(schema), controller.preview);
router.post("/", requireAuth, validate(schema), controller.create);

export default router;
