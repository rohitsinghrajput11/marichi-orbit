import type { Request, Response } from "express";
import * as chatService from "./chat.service.js";

export async function listConversations(req: Request, res: Response) {
  res.json(await chatService.listConversations(req.user!));
}

export async function createDirect(req: Request, res: Response) {
  res.status(201).json(await chatService.createDirectConversation(req.user!, String(req.body.userId)));
}

export async function createGroup(req: Request, res: Response) {
  res.status(201).json(await chatService.createGroupConversation(req.user!, String(req.body.name), req.body.memberIds ?? []));
}

export async function getMessages(req: Request, res: Response) {
  res.json(await chatService.getMessages(req.user!, String(req.params.convId), req.query.before as string | undefined));
}

export async function sendMessage(req: Request, res: Response) {
  res.status(201).json(await chatService.sendMessage(req.user!, String(req.params.convId), String(req.body.text ?? ""), req.body.attachments));
}

export async function uploadFile(req: Request, res: Response) {
  const file = req.file;
  if (!file) { res.status(400).json({ message: "File is required" }); return; }
  res.json(await chatService.uploadChatFile(req.user!, String(req.params.convId), file));
}

export async function serveFile(req: Request, res: Response) {
  await chatService.serveChatFile(req.user!, String(req.params.convId), String(req.params.attachmentId), res);
}

export async function markSeen(req: Request, res: Response) {
  res.json(await chatService.markSeen(req.user!, String(req.params.convId)));
}

export async function setTyping(req: Request, res: Response) {
  res.json(await chatService.setTyping(req.user!, String(req.params.convId)));
}

export async function pollMessages(req: Request, res: Response) {
  const since = req.query.since ? String(req.query.since) : new Date(Date.now() - 5000).toISOString();
  res.json(await chatService.poll(req.user!, String(req.params.convId), since));
}

export async function listUsers(req: Request, res: Response) {
  res.json(await chatService.listOrgUsers(req.user!));
}

export async function getUnread(req: Request, res: Response) {
  res.json(await chatService.getUnreadCount(req.user!));
}

export async function streamEvents(req: Request, res: Response) {
  try {
    await chatService.connectSse(req.user!, String(req.params.convId), res);
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(err.status ?? 500).json({ message: err.message ?? "SSE error" });
    }
  }
}
