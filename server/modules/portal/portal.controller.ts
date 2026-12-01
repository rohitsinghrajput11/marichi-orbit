import type { Request, Response } from "express";
import * as service from "./portal.service.js";

export async function home(req: Request, res: Response) {
  res.json(await service.home(req.user!));
}

export async function invoicePdf(req: Request, res: Response) {
  const file = await service.invoicePdf(req.user!, String(req.params.invoiceId));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${file.number}.pdf"`);
  res.send(file.buffer);
}

export async function rate(req: Request, res: Response) {
  res.status(201).json(await service.rate(req.user!, req.body));
}
