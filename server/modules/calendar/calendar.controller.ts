import type { Request, Response } from "express";
import * as service from "./calendar.service.js";

function feedUrl(req: Request, token: string) {
  const base = process.env.API_PUBLIC_URL ?? `${req.protocol}://${req.get("host")}`;
  return `${base}/api/v1/public/calendar/${token}.ics`;
}

export async function status(req: Request, res: Response) {
  res.json(await service.feedStatus(req.user!));
}

export async function create(req: Request, res: Response) {
  const { token } = await service.createFeed(req.user!);
  res.status(201).json({ url: feedUrl(req, token), path: `/api/v1/public/calendar/${token}.ics` });
}

export async function revoke(req: Request, res: Response) {
  await service.revokeFeed(req.user!);
  res.status(204).end();
}

export async function feed(req: Request, res: Response) {
  const ics = await service.buildFeed(String(req.params.token));
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=900");
  res.send(ics);
}
