import type { Request, Response } from "express";
import * as financeService from "./finance.service.js";

export async function getProjectBudget(req: Request, res: Response) {
  res.json(await financeService.getProjectBudget(req.user!, String(req.params.projectId)));
}

export async function utilization(req: Request, res: Response) {
  res.json(await financeService.utilization(req.user!, req.validatedQuery));
}

export async function billableSummary(req: Request, res: Response) {
  res.json(await financeService.billableSummary(req.user!, req.validatedQuery));
}

export async function invoiceExport(req: Request, res: Response) {
  const result = await financeService.invoiceExport(req.user!, req.validatedQuery);
  if (typeof result === "string") {
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="invoice-hours.csv"');
    return res.send(result);
  }
  res.json(result);
}
