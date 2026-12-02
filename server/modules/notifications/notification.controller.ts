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

export async function softDelete(req: Request, res: Response) {
  await notificationService.softDeleteNotification(req.user!.id, String(req.params.notificationId));
  res.status(204).end();
}

export async function listTrash(req: Request, res: Response) {
  res.json(await notificationService.listTrashedNotifications(req.user!.id));
}

export async function restoreFromTrash(req: Request, res: Response) {
  await notificationService.restoreNotification(req.user!.id, String(req.params.notificationId));
  res.status(204).end();
}

export async function clearTrash(req: Request, res: Response) {
  await notificationService.clearNotificationTrash(req.user!.id);
  res.status(204).end();
}
