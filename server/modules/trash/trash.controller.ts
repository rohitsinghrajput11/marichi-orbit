import type { Request, Response } from "express";
import * as service from "./trash.service.js";

export async function list(req: Request, res: Response) {
  res.json(await service.listTrash(req.user!, req.validatedQuery));
}

export async function restoreComment(req: Request, res: Response) {
  res.json(await service.restoreComment(req.user!, String(req.params.commentId)));
}

export async function restoreAttachment(req: Request, res: Response) {
  res.json(await service.restoreAttachment(req.user!, String(req.params.attachmentId)));
}
