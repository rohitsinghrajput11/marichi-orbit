import type { Request, Response } from "express";
import { authorize } from "../roles/authorization.service.js";
import { listAuditEvents, recordAudit } from "./audit.service.js";
import { buildBrandedExport, sendExport } from "../reports/export.js";

export async function listEvents(req: Request, res: Response) {
  await authorize(req.user!, "org.audit.view");
  res.json(await listAuditEvents(req.user!, req.validatedQuery));
}

export async function exportEvents(req: Request, res: Response) {
  await authorize(req.user!, "org.audit.export");
  const { format, ...filters } = req.validatedQuery;
  const result = await listAuditEvents(req.user!, { ...filters, page: 1, limit: 10000 });
  await recordAudit({ user: req.user!, action: "audit.exported", entityType: "AuditEvent", metadata: { rows: result.items.length, format, filters } });
  const file = await buildBrandedExport(
    req.user!.orgId,
    format,
    "Audit events",
    ["timestamp", "actorId", "action", "entityType", "entityId", "projectId", "ip"],
    result.items.map((e: any) => [e.timestamp?.toISOString(), e.actorId, e.action, e.entityType, e.entityId, e.projectId, e.ip])
  );
  sendExport(res, "audit-events", file);
}
