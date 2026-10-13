import type { Request, Response } from "express";
import * as commentService from "./comment.service.js";

export async function listComments(req: Request, res: Response) {
  res.json(await commentService.listComments(req.user!, String(req.params.workItemId)));
}

export async function createComment(req: Request, res: Response) {
  res.status(201).json(await commentService.createComment(req.user!, String(req.params.workItemId), req.body));
}

export async function updateComment(req: Request, res: Response) {
  res.json(await commentService.updateComment(req.user!, String(req.params.commentId), req.body.content));
}

export async function deleteComment(req: Request, res: Response) {
  await commentService.deleteComment(req.user!, String(req.params.commentId));
  res.status(204).end();
}

export async function toggleReaction(req: Request, res: Response) {
  res.json(await commentService.toggleReaction(req.user!, String(req.params.commentId), req.body.emoji));
}
