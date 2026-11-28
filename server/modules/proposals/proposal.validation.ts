import { z } from "zod";
import { money } from "../../middleware/validate.middleware.js";

const id = z.string().regex(/^[a-f0-9]{24}$/i);

const line = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().min(0.01).max(100000),
  rate: money,
  milestone: z.boolean().optional(),
});

export const createSchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().max(5000).optional(),
  clientId: id.optional().or(z.literal("")),
  prospect: z.object({ name: z.string().min(1).max(120), company: z.string().max(200).optional(), email: z.email().optional() }).optional(),
  workspaceId: id,
  billingModel: z.enum(["fixed_price", "time_and_material", "retainer", "milestone_based"]).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  lines: z.array(line).min(1).max(100),
  taxPercent: z.number().min(0).max(100).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  terms: z.string().max(5000).optional(),
  contractText: z.string().max(50000).optional(),
  requireSignature: z.boolean().optional(),
});

export const updateSchema = createSchema.partial();

export const listSchema = z.object({ status: z.enum(["draft", "sent", "accepted", "declined", "expired"]).optional() });

export const sendSchema = z.object({ to: z.email().optional() });

export const statusSchema = z.object({ status: z.enum(["draft", "declined"]) });

export const acceptSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.email().optional(),
  title: z.string().max(120).optional(),
  agree: z.literal(true).optional(),
});

export const declineSchema = z.object({ reason: z.string().max(1000).optional() });
