import type { Request, Response } from "express";
import * as reportService from "./report.service.js";

const projectId = (req: Request) => String(req.params.projectId);

function sendCsv(res: Response, name: string, csv: string) {
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${name}.csv"`);
  res.send(csv);
}

export async function dashboard(req: Request, res: Response) {
  res.json(await reportService.dashboard(req.user!));
}

export async function portfolio(req: Request, res: Response) {
  res.json(await reportService.portfolio(req.user!, req.validatedQuery));
}

export async function projectSummary(req: Request, res: Response) {
  res.json(await reportService.projectSummary(req.user!, projectId(req)));
}

export async function workload(req: Request, res: Response) {
  res.json(await reportService.workload(req.user!, req.validatedQuery));
}

export async function timeline(req: Request, res: Response) {
  res.json(await reportService.timeline(req.user!, projectId(req)));
}

export async function calendar(req: Request, res: Response) {
  res.json(await reportService.calendar(req.user!, projectId(req), req.validatedQuery));
}

export async function cumulativeFlow(req: Request, res: Response) {
  res.json(await reportService.cumulativeFlow(req.user!, projectId(req), req.validatedQuery));
}

export async function generateStatusReport(req: Request, res: Response) {
  res.status(201).json(await reportService.generateStatusReport(req.user!, projectId(req)));
}

export async function listStatusReports(req: Request, res: Response) {
  res.json(await reportService.listStatusReports(req.user!, projectId(req)));
}

export async function getStatusReport(req: Request, res: Response) {
  res.json(await reportService.getStatusReport(req.user!, String(req.params.reportId)));
}

export async function updateStatusReport(req: Request, res: Response) {
  res.json(await reportService.updateStatusReport(req.user!, String(req.params.reportId), req.body));
}

export async function exportWorkItems(req: Request, res: Response) {
  sendCsv(res, "work-items", await reportService.exportWorkItems(req.user!, projectId(req)));
}

export async function exportTimeLogs(req: Request, res: Response) {
  sendCsv(res, "time-logs", await reportService.exportTimeLogs(req.user!, projectId(req), req.validatedQuery));
}

export async function exportPortfolio(req: Request, res: Response) {
  sendCsv(res, "portfolio", await reportService.exportPortfolio(req.user!, req.validatedQuery));
}

export async function search(req: Request, res: Response) {
  res.json(await reportService.search(req.user!, req.validatedQuery.q));
}
