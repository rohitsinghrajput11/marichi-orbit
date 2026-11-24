import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./push.controller.js";

const subscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

const router = Router();

router.get("/config", requireAuth, controller.config);
router.post("/subscribe", requireAuth, validate(subscriptionSchema), controller.subscribe);
router.post("/unsubscribe", requireAuth, validate(z.object({ endpoint: z.string().max(2000) })), controller.unsubscribe);
router.post("/test", requireAuth, controller.test);

export default router;
