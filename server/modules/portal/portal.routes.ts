import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { objectId, validate } from "../../middleware/validate.middleware.js";
import * as controller from "./portal.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/home", controller.home);
router.get("/invoices/:invoiceId/pdf", controller.invoicePdf);
router.post("/ratings", validate(z.object({ projectId: objectId, milestoneId: objectId.optional(), rating: z.number().int().min(1).max(5), comment: z.string().max(2000).optional() })), controller.rate);

export default router;
