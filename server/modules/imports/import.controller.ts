import type { Request, Response } from "express";
import * as importService from "./import.service.js";

export async function template(req: Request, res: Response) {
  const kind = req.params.kind as "clients" | "projects";
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${kind}-import-template.xlsx"`);
  res.send(await importService.template(kind));
}

export async function importClients(req: Request, res: Response) {
  res.json(await importService.importClients(req.user!, req.body));
}

export async function importProjects(req: Request, res: Response) {
  res.json(await importService.importProjects(req.user!, req.body));
}
