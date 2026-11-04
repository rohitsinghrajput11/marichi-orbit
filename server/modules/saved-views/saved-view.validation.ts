import { z } from "zod";
import { objectId } from "../../middleware/validate.middleware.js";

const filters = z.record(z.string().max(50), z.union([z.string().max(500), z.boolean(), z.number()])).refine((f) => Object.keys(f).length <= 30, "Too many filters");

export const createSavedViewSchema = z.object({
  name: z.string().min(1).max(100),
  projectId: objectId.optional(),
  filters: filters.default({}),
  sort: z.string().max(50).optional(),
  groupBy: z.string().max(50).optional(),
  shared: z.boolean().default(false),
});

export const updateSavedViewSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  filters: filters.optional(),
  sort: z.string().max(50).nullable().optional(),
  groupBy: z.string().max(50).nullable().optional(),
  shared: z.boolean().optional(),
});

export const listSavedViewsSchema = z.object({
  projectId: objectId.optional(),
});
