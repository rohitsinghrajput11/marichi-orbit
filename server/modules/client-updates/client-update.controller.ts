import type { Request, Response } from "express";
import * as service from "./client-update.service.js";

const token = (req: Request) => String(req.params.token);
const projectId = (req: Request) => String(req.params.projectId);

export async function getReviewLink(req: Request, res: Response) {
  res.json(await service.getReviewLink(token(req)));
}

export async function decideByLink(req: Request, res: Response) {
  res.json(await service.decideByLink(token(req), req.body));
}

export async function getFeedbackLink(req: Request, res: Response) {
  res.json(await service.getFeedbackLink(token(req)));
}

export async function submitFeedback(req: Request, res: Response) {
  res.status(201).json(await service.submitFeedback(token(req), req.body));
}

export async function listFeedback(req: Request, res: Response) {
  res.json(await service.listFeedback(req.user!, projectId(req)));
}

export async function previewClientReport(req: Request, res: Response) {
  res.json(await service.previewClientReport(req.user!, projectId(req)));
}

export async function sendClientReport(req: Request, res: Response) {
  res.json(await service.sendClientReportNow(req.user!, projectId(req)));
}
