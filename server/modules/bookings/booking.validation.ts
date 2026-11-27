import { z } from "zod";

const id = z.string().regex(/^[a-f0-9]{24}$/i);

export const listSchema = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), userId: id.optional(), projectId: id.optional() });

export const createSchema = z.object({
  userId: id,
  projectId: id,
  from: z.coerce.date(),
  to: z.coerce.date(),
  hoursPerWeek: z.number().min(0.5).max(80),
  status: z.enum(["tentative", "confirmed"]).optional(),
  note: z.string().max(500).optional(),
});

export const updateSchema = createSchema.partial();
