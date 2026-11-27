import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./expense.controller.js";
import * as schema from "./expense.validation.js";

const router = Router();

router.get("/projects/:projectId/expenses", requireAuth, validate(schema.listSchema, "query"), controller.list);
router.post("/projects/:projectId/expenses", requireAuth, validate(schema.createSchema), controller.create);
router.patch("/expenses/:expenseId", requireAuth, validate(schema.updateSchema), controller.update);
router.delete("/expenses/:expenseId", requireAuth, controller.remove);
router.post("/expenses/:expenseId/decision", requireAuth, validate(schema.decisionSchema), controller.decide);

export default router;
