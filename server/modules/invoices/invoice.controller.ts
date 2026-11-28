import type { Request, Response } from "express";
import * as service from "./invoice.service.js";

const id = (req: Request) => String(req.params.invoiceId);

export async function billableMilestones(req: Request, res: Response) {
  res.json(await service.billableMilestones(req.user!, String(req.params.projectId)));
}

export async function billableExpenses(req: Request, res: Response) {
  res.json(await service.billableExpenses(req.user!, String(req.params.projectId)));
}

export async function fromMilestones(req: Request, res: Response) {
  res.status(201).json(await service.invoiceFromMilestones(req.user!, req.body));
}

export async function fromHours(req: Request, res: Response) {
  res.status(201).json(await service.invoiceFromHours(req.user!, req.body));
}

export async function list(req: Request, res: Response) {
  res.json(await service.listInvoices(req.user!, req.validatedQuery));
}

export async function get(req: Request, res: Response) {
  res.json(await service.getInvoice(req.user!, id(req)));
}

export async function pdf(req: Request, res: Response) {
  const file = await service.invoicePdf(req.user!, id(req));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${file.number}.pdf"`);
  res.send(file.buffer);
}

export async function approve(req: Request, res: Response) {
  res.json(await service.approveInvoice(req.user!, id(req)));
}

export async function setStatus(req: Request, res: Response) {
  res.json(await service.setStatus(req.user!, id(req), req.body.status));
}

export async function email(req: Request, res: Response) {
  res.json(await service.emailInvoice(req.user!, id(req), req.body?.to));
}
