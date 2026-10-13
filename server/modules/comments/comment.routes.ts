import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./comment.controller.js";
import * as schema from "./comment.validation.js";

const router = Router();

router.get("/work-items/:workItemId/comments", requireAuth, controller.listComments);
router.post("/work-items/:workItemId/comments", requireAuth, validate(schema.createCommentSchema), controller.createComment);
router.patch("/comments/:commentId", requireAuth, validate(schema.updateCommentSchema), controller.updateComment);
router.delete("/comments/:commentId", requireAuth, controller.deleteComment);
router.post("/comments/:commentId/reactions", requireAuth, validate(schema.reactionSchema), controller.toggleReaction);

export default router;
