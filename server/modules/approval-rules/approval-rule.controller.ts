import type { Request, Response } from "express";
import * as service from "./approval-rule.service.js";

const clean = (body: any) => ({ ...body, currency: body.currency || undefined });

export async function list(req: Request, res: Response) {
  res.json(await service.listRules(req.user!));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.createRule(req.user!, clean(req.body)));
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateRule(req.user!, String(req.params.ruleId), clean(req.body)));
}

export async function remove(req: Request, res: Response) {
  await service.deleteRule(req.user!, String(req.params.ruleId));
  res.status(204).end();
}
