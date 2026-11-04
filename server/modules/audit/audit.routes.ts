import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { objectId, pageQuery, validate } from "../../middleware/validate.middleware.js";
import { formatQuery } from "../reports/export.js";
import * as controller from "./audit.controller.js";

const router = Router();

export const querySchema = pageQuery.extend({
  action: z.string().max(100).optional(),
  entityType: z.string().max(100).optional(),
  entityId: objectId.optional(),
  actorId: objectId.optional(),
  projectId: objectId.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

router.use(requireAuth);

router.get("/", validate(querySchema, "query"), controller.listEvents);
router.get("/export", validate(querySchema.extend(formatQuery.shape), "query"), controller.exportEvents);

export default router;
