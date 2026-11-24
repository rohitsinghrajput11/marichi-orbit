import { z } from "zod";

export const listLeaveSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  userId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  status: z.enum(["pending", "approved", "rejected", "cancelled"]).optional(),
  mine: z.enum(["true", "false"]).optional(),
});

export const requestLeaveSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  type: z.enum(["vacation", "sick", "personal", "public_holiday", "other"]).optional(),
  halfDay: z.boolean().optional(),
  note: z.string().max(1000).optional(),
  userId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
});

export const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(1000).optional(),
});
