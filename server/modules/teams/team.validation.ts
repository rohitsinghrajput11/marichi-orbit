import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const createTeamSchema = z.object({
  name: z.string().min(1).max(120),
  department: z.string().max(100).optional(),
  leadId: objectId.optional(),
  memberIds: z.array(objectId).max(200).optional(),
});

export const updateTeamSchema = createTeamSchema.partial();
