import type { Request, Response } from "express";
import * as service from "./expense.service.js";

export async function list(req: Request, res: Response) {
  res.json(await service.listExpenses(req.user!, String(req.params.projectId), req.validatedQuery));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.createExpense(req.user!, String(req.params.projectId), req.body));
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateExpense(req.user!, String(req.params.expenseId), req.body));
}

export async function remove(req: Request, res: Response) {
  await service.deleteExpense(req.user!, String(req.params.expenseId));
  res.status(204).end();
}

export async function decide(req: Request, res: Response) {
  res.json(await service.decideExpense(req.user!, String(req.params.expenseId), req.body.decision, req.body.reason));
}
