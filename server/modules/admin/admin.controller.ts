import type { Request, Response } from "express";
import * as adminService from "./admin.service.js";

export async function overview(req: Request, res: Response) {
  res.json(await adminService.getAdminOverview(req.user!));
}
