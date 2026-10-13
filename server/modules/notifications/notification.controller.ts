import type { Request, Response } from "express";
import * as notificationService from "./notification.service.js";

export async function listNotifications(req: Request, res: Response) {
  res.json(await notificationService.listNotifications(req.user!.id, req.validatedQuery));
}

export async function markRead(req: Request, res: Response) {
  const notification = await notificationService.markRead(req.user!.id, String(req.params.notificationId));
  if (!notification) return res.status(404).json({ message: "Notification not found" });
  res.json(notification);
}

export async function markAllRead(req: Request, res: Response) {
  await notificationService.markAllRead(req.user!.id);
  res.status(204).end();
}
