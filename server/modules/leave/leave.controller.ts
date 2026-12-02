import type { Request, Response } from "express";
import * as service from "./leave.service.js";

export async function list(req: Request, res: Response) {
  res.json(await service.listLeave(req.user!, req.validatedQuery));
}

export async function request(req: Request, res: Response) {
  res.status(201).json(await service.requestLeave(req.user!, req.body));
}

export async function decide(req: Request, res: Response) {
  res.json(await service.decideLeave(req.user!, String(req.params.leaveId), req.body.decision, req.body.note));
}

export async function cancel(req: Request, res: Response) {
  res.json(await service.cancelLeave(req.user!, String(req.params.leaveId)));
}

export async function myStats(req: Request, res: Response) {
  res.json(await service.myLeaveStats(req.user!));
}
