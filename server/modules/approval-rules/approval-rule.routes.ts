import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./approval-rule.controller.js";

const ruleSchema = z.object({
  name: z.string().min(1).max(120),
  entity: z.enum(["expense", "invoice"]),
  minAmount: z.number().min(0).max(1e12),
  currency: z.string().regex(/^[A-Z]{3}$/).optional().or(z.literal("")),
  approvalsRequired: z.number().int().min(1).max(5),
  approverRoles: z.array(z.string().max(20)).max(20).optional(),
  active: z.boolean().optional(),
});

const router = Router();

router.use(requireAuth);

router.get("/", controller.list);
router.post("/", validate(ruleSchema), controller.create);
router.patch("/:ruleId", validate(ruleSchema.partial()), controller.update);
router.delete("/:ruleId", controller.remove);

export default router;
