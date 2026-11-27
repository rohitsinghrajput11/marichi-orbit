import { z } from "zod";
import { money } from "../../middleware/validate.middleware.js";

const id = z.string().regex(/^[a-f0-9]{24}$/i);

export const createSchema = z.object({
  date: z.coerce.date(),
  category: z.enum(["travel", "software", "hardware", "subcontractor", "meals", "other"]).optional(),
  description: z.string().min(1).max(300),
  amount: money,
  billable: z.boolean().optional(),
  receiptAttachmentId: id.optional(),
});

export const updateSchema = createSchema.partial();

export const listSchema = z.object({ status: z.enum(["pending", "approved", "rejected"]).optional() });

export const decisionSchema = z.object({ decision: z.enum(["approved", "rejected"]), reason: z.string().max(500).optional() });
