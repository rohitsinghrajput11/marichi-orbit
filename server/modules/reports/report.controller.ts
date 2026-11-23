import type { Request, Response } from "express";
import { sendExport } from "./export.js";
import * as reportService from "./report.service.js";

const projectId = (req: Request) => String(req.params.projectId);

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
  sendExport(res, "work-items", await reportService.exportWorkItems(req.user!, projectId(req), req.validatedQuery.format));
}

export async function exportTimeLogs(req: Request, res: Response) {
  sendExport(res, "time-logs", await reportService.exportTimeLogs(req.user!, projectId(req), req.validatedQuery));
}

export async function exportAllTimeLogs(req: Request, res: Response) {
  sendExport(res, "time-logs", await reportService.exportAllTimeLogs(req.user!, req.validatedQuery));
}

export async function exportPortfolio(req: Request, res: Response) {
  sendExport(res, "portfolio", await reportService.exportPortfolio(req.user!, req.validatedQuery));
}

export async function exportMyWork(req: Request, res: Response) {
  sendExport(res, "my-work", await reportService.exportMyWork(req.user!, req.validatedQuery.format));
}

export async function exportUsers(req: Request, res: Response) {
  sendExport(res, "users", await reportService.exportUsers(req.user!, req.validatedQuery));
}

export async function exportMilestones(req: Request, res: Response) {
  sendExport(res, "milestones", await reportService.exportMilestones(req.user!, projectId(req), req.validatedQuery.format));
}

export async function exportFinancials(req: Request, res: Response) {
  sendExport(res, "financial-summary", await reportService.exportFinancials(req.user!, projectId(req), req.validatedQuery.format));
}

export async function exportInvoice(req: Request, res: Response) {
  sendExport(res, "invoice-hours", await reportService.exportInvoice(req.user!, req.validatedQuery));
}

export async function projectActivity(req: Request, res: Response) {
  res.json(await reportService.projectActivity(req.user!, projectId(req), req.validatedQuery));
}

export async function branding(req: Request, res: Response) {
  res.json(await reportService.branding(req.user!));
}

export async function search(req: Request, res: Response) {
  res.json(await reportService.search(req.user!, req.validatedQuery.q));
}
