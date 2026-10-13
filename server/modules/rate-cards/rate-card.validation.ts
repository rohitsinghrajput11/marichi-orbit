import { z } from "zod";
import { money, objectId } from "../../middleware/validate.middleware.js";

const entry = z.object({
  userId: objectId.optional(),
  designation: z.string().max(100).optional(),
  billRate: money,
  costRate: money,
  effectiveFrom: z.coerce.date(),
  effectiveTo: z.coerce.date().optional(),
});

export const createRateCardSchema = z.object({
  name: z.string().min(1).max(120),
  projectId: objectId.optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).default("INR"),
  entries: z.array(entry).min(1).max(500),
});

export const updateRateCardSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  entries: z.array(entry).min(1).max(500).optional(),
});

export const listRateCardsSchema = z.object({
  projectId: objectId.optional(),
});
