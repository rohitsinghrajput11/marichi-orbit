import type { AuthUser } from "../../middleware/auth.middleware.js";
import { AuditEvent } from "./audit-event.model.js";

const SECRET_KEYS = ["password", "token", "secret", "mfaSecret", "recoveryCodes", "refreshToken", "code"];

function clean(value: any): any {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(clean);
  if (value._bsontype || value instanceof Date) return value;
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(value)) {
    if (!SECRET_KEYS.includes(key)) result[key] = clean(val);
  }
  return result;
}

export async function recordAudit(data: {
  user?: AuthUser | null;
  orgId?: any;
  action: string;
  entityType: string;
  entityId?: any;
  projectId?: any;
  before?: any;
  after?: any;
  metadata?: any;
  ip?: string;
}) {
  await AuditEvent.create({
    orgId: data.orgId ?? data.user?.orgId,
    actorId: data.user?.id,
    action: data.action,
    entityType: data.entityType,
    entityId: data.entityId,
    projectId: data.projectId,
    before: clean(data.before),
    after: clean(data.after),
    metadata: clean(data.metadata),
    ip: data.ip,
  });
}

export async function listAuditEvents(user: AuthUser, query: any) {
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.actorId) filter.actorId = query.actorId;
  if (query.projectId) filter.projectId = query.projectId;
  if (query.from || query.to) {
    filter.timestamp = {};
    if (query.from) filter.timestamp.$gte = query.from;
    if (query.to) filter.timestamp.$lte = query.to;
  }
  const [items, total] = await Promise.all([
    AuditEvent.find(filter)
      .sort({ timestamp: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AuditEvent.countDocuments(filter),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}
