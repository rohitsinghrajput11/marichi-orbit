import { z } from "zod";

const id = z.string().regex(/^[a-f0-9]{24}$/i);

const item = z.object({
  title: z.string().min(1).max(200),
  type: z.string().max(30).optional(),
  description: z.string().max(10000).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  estimateHours: z.number().min(0).max(1000).optional(),
  offsetDays: z.number().int().min(0).max(365).optional(),
  checklist: z.array(z.string().min(1).max(500)).max(50).optional(),
  subtasks: z.array(z.string().min(1).max(200)).max(30).optional(),
  visibility: z.enum(["internal", "shared"]).optional(),
});

export const createSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(1000).optional(),
  projectType: z.enum(["product", "service", "both"]).optional(),
  items: z.array(item).min(1).max(100),
});

export const updateSchema = createSchema.partial();

export const fromItemsSchema = z.object({ name: z.string().min(1).max(120), description: z.string().max(1000).optional(), ids: z.array(id).min(1).max(100) });

export const applySchema = z.object({ startDate: z.coerce.date().optional(), assigneeId: id.optional(), parentId: id.optional() });

export const listSchema = z.object({ projectType: z.enum(["product", "service"]).optional() });
