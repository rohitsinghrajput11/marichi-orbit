import type { Request, Response } from "express";
import * as importService from "./import.service.js";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function sendXlsx(res: Response, name: string, buffer: Buffer) {
  res.setHeader("Content-Type", XLSX);
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.send(buffer);
}

export async function template(req: Request, res: Response) {
  const kind = req.params.kind as importService.Kind;
  sendXlsx(res, `${kind}-import-template.xlsx`, await importService.template(kind));
}

export async function exportSheet(req: Request, res: Response) {
  const kind = req.params.kind as importService.Kind;
  sendXlsx(res, `${kind}-${new Date().toISOString().slice(0, 10)}.xlsx`, await importService.exportSheet(req.user!, kind, req.validatedQuery?.projectId));
}

export async function importClients(req: Request, res: Response) {
  res.json(await importService.importClients(req.user!, req.body));
}

export async function importProjects(req: Request, res: Response) {
  res.json(await importService.importProjects(req.user!, req.body));
}

export async function importTasks(req: Request, res: Response) {
  res.json(await importService.importTasks(req.user!, req.body));
}

export async function importUsers(req: Request, res: Response) {
  res.json(await importService.importUsers(req.user!, req.body));
}
