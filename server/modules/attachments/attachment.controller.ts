import type { Request, Response } from "express";
import * as attachmentService from "./attachment.service.js";

export async function uploadAttachment(req: Request, res: Response) {
  res.status(201).json(await attachmentService.uploadAttachment(req.user!, req.file, req.body));
}

export async function listAttachments(req: Request, res: Response) {
  const { projectId, workItemId } = req.validatedQuery;
  res.json(await attachmentService.listAttachments(req.user!, projectId, workItemId));
}

export async function downloadAttachment(req: Request, res: Response) {
  const file = await attachmentService.getDownload(req.user!, String(req.params.attachmentId));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.download(file.filePath, file.fileName);
}

export async function previewAttachment(req: Request, res: Response) {
  const file = await attachmentService.getDownload(req.user!, String(req.params.attachmentId));
  const mime = file.fileType ?? "application/octet-stream";
  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(file.fileName)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.sendFile(file.filePath);
}

export async function uploadVersion(req: Request, res: Response) {
  res.status(201).json(await attachmentService.uploadVersion(req.user!, req.file, String(req.params.attachmentId)));
}

export async function getVersions(req: Request, res: Response) {
  res.json(await attachmentService.getVersions(req.user!, String(req.params.attachmentId)));
}

export async function deleteAttachment(req: Request, res: Response) {
  await attachmentService.deleteAttachment(req.user!, String(req.params.attachmentId));
  res.status(204).end();
}
