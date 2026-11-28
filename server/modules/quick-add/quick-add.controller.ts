import type { Request, Response } from "express";
import * as service from "./quick-add.service.js";

export async function preview(req: Request, res: Response) {
  res.json(await service.preview(req.user!, req.body));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.quickAdd(req.user!, req.body));
}
