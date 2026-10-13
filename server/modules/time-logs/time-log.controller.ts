import type { Request, Response } from "express";
import * as timeLogService from "./time-log.service.js";

export async function createTimeLog(req: Request, res: Response) {
  res.status(201).json(await timeLogService.createTimeLog(req.user!, req.body));
}

export async function updateTimeLog(req: Request, res: Response) {
  res.json(await timeLogService.updateTimeLog(req.user!, String(req.params.timeLogId), req.body));
}

export async function deleteTimeLog(req: Request, res: Response) {
  await timeLogService.deleteTimeLog(req.user!, String(req.params.timeLogId));
  res.status(204).end();
}

export async function listMyTimeLogs(req: Request, res: Response) {
  res.json(await timeLogService.listMyTimeLogs(req.user!, req.validatedQuery));
}

export async function mySummary(req: Request, res: Response) {
  res.json(await timeLogService.mySummary(req.user!, req.validatedQuery));
}

export async function listProjectTimeLogs(req: Request, res: Response) {
  res.json(await timeLogService.listProjectTimeLogs(req.user!, String(req.params.projectId), req.validatedQuery));
}

export async function projectSummary(req: Request, res: Response) {
  res.json(await timeLogService.projectTimeSummary(req.user!, String(req.params.projectId)));
}

export async function getTimer(req: Request, res: Response) {
  res.json(await timeLogService.getTimer(req.user!));
}

export async function startTimer(req: Request, res: Response) {
  res.status(201).json(await timeLogService.startTimer(req.user!, req.body.workItemId));
}

export async function stopTimer(req: Request, res: Response) {
  res.json(await timeLogService.stopTimer(req.user!, req.body?.description));
}
