import type { Request, Response } from "express";
import { authorize } from "../roles/authorization.service.js";
import { listAuditEvents, recordAudit } from "./audit.service.js";
import { toCsv } from "../reports/csv.js";

export async function listEvents(req: Request, res: Response) {
  await authorize(req.user!, "org.audit.view");
  res.json(await listAuditEvents(req.user!, req.validatedQuery));
}

export async function exportEvents(req: Request, res: Response) {
  await authorize(req.user!, "org.audit.export");
  const result = await listAuditEvents(req.user!, { ...req.validatedQuery, page: 1, limit: 10000 });
  await recordAudit({ user: req.user!, action: "audit.exported", entityType: "AuditEvent", metadata: { rows: result.items.length, filters: req.validatedQuery } });
  const csv = toCsv(
    ["timestamp", "actorId", "action", "entityType", "entityId", "projectId", "ip"],
    result.items.map((e: any) => [e.timestamp?.toISOString(), e.actorId, e.action, e.entityType, e.entityId, e.projectId, e.ip])
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="audit-events.csv"');
  res.send(csv);
}
