import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

export const createCommentSchema = z.object({
  content: z.string().min(1).max(10000),
  visibility: z.enum(["internal", "shared"]).optional(),
  mentionIds: z.array(objectId).max(50).optional(),
});

export const updateCommentSchema = z.object({
  content: z.string().min(1).max(10000),
});

export const reactionSchema = z.object({
  emoji: z.string().min(1).max(16),
});
