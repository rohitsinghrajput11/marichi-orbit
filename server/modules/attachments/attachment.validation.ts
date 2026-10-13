import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const uploadSchema = z.object({
  projectId: objectId,
  workItemId: objectId.optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
  previousVersionId: objectId.optional(),
});

export const listSchema = z.object({
  projectId: objectId,
  workItemId: objectId.optional(),
});
