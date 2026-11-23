import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./client-update.controller.js";
import * as schema from "./client-update.validation.js";

const linkLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.LINK_RATE_LIMIT ?? 60), standardHeaders: true, legacyHeaders: false });

export const publicRoutes = Router();

publicRoutes.use(linkLimiter);
publicRoutes.get("/review/:token", controller.getReviewLink);
publicRoutes.post("/review/:token", validate(schema.decisionSchema), controller.decideByLink);
publicRoutes.get("/feedback/:token", controller.getFeedbackLink);
publicRoutes.post("/feedback/:token", validate(schema.feedbackSchema), controller.submitFeedback);

const router = Router();

router.get("/projects/:projectId/feedback", requireAuth, controller.listFeedback);
router.get("/projects/:projectId/client-report", requireAuth, controller.previewClientReport);
router.post("/projects/:projectId/client-report/send", requireAuth, controller.sendClientReport);

export default router;
