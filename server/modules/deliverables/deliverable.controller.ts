import type { Request, Response } from "express";
import * as deliverableService from "./deliverable.service.js";

const deliverableId = (req: Request) => String(req.params.deliverableId);

export async function submit(req: Request, res: Response) {
  res.status(201).json(await deliverableService.submitDeliverable(req.user!, deliverableId(req), req.body));
}

export async function decide(req: Request, res: Response) {
  res.json(await deliverableService.decideDeliverable(req.user!, deliverableId(req), req.body));
}

export async function listReviews(req: Request, res: Response) {
  res.json(await deliverableService.listReviews(req.user!, deliverableId(req)));
}

export async function pending(req: Request, res: Response) {
  res.json(await deliverableService.pendingForClient(req.user!));
}
