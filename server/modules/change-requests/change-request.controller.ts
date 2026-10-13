import type { Request, Response } from "express";
import * as crService from "./change-request.service.js";

const crId = (req: Request) => String(req.params.changeRequestId);

export async function create(req: Request, res: Response) {
  res.status(201).json(await crService.createChangeRequest(req.user!, String(req.params.projectId), req.body));
}

export async function list(req: Request, res: Response) {
  res.json(await crService.listChangeRequests(req.user!, String(req.params.projectId), req.validatedQuery));
}

export async function get(req: Request, res: Response) {
  res.json(await crService.getChangeRequest(req.user!, crId(req)));
}

export async function assess(req: Request, res: Response) {
  res.json(await crService.assessChangeRequest(req.user!, crId(req), req.body));
}

export async function internalDecision(req: Request, res: Response) {
  res.json(await crService.internalDecision(req.user!, crId(req), req.body));
}

export async function clientDecision(req: Request, res: Response) {
  res.json(await crService.clientDecision(req.user!, crId(req), req.body));
}

export async function withdraw(req: Request, res: Response) {
  res.json(await crService.withdrawChangeRequest(req.user!, crId(req)));
}
