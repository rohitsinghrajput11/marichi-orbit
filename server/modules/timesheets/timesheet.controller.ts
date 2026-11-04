import type { Request, Response } from "express";
import * as timesheetService from "./timesheet.service.js";

const timesheetId = (req: Request) => String(req.params.timesheetId);

export async function getCurrent(req: Request, res: Response) {
  res.json(await timesheetService.getMyTimesheet(req.user!, req.validatedQuery.date));
}

export async function listMine(req: Request, res: Response) {
  res.json(await timesheetService.listMyTimesheets(req.user!));
}

export async function approvalQueue(req: Request, res: Response) {
  res.json(await timesheetService.approvalQueue(req.user!));
}

export async function unlockable(req: Request, res: Response) {
  res.json(await timesheetService.unlockableTimesheets(req.user!));
}

export async function getTimesheet(req: Request, res: Response) {
  res.json(await timesheetService.getTimesheet(req.user!, timesheetId(req)));
}

export async function submit(req: Request, res: Response) {
  res.json(await timesheetService.submitTimesheet(req.user!, timesheetId(req)));
}

export async function approve(req: Request, res: Response) {
  res.json(await timesheetService.approveTimesheet(req.user!, timesheetId(req), req.body?.logIds));
}

export async function reject(req: Request, res: Response) {
  res.json(await timesheetService.rejectTimesheet(req.user!, timesheetId(req), req.body.reason, req.body.logIds));
}

export async function unlock(req: Request, res: Response) {
  res.json(await timesheetService.unlockTimesheet(req.user!, timesheetId(req), req.body.reason));
}
