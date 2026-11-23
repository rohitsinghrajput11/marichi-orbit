import { z } from "zod";

export const importSchema = z
  .object({
    csv: z.string().max(2_000_000).optional(),
    xlsx: z.string().min(1).max(4_000_000).optional(),
    dryRun: z.boolean().default(true),
    sendInvites: z.boolean().default(true),
    projectId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  })
  .refine((d) => d.csv || d.xlsx, "csv or xlsx is required");

export const templateSchema = z.object({
  kind: z.enum(["clients", "projects", "users", "tasks"]),
});

export const exportSchema = z.object({
  kind: z.enum(["clients", "projects", "tasks"]),
});

export const exportQuerySchema = z.object({
  projectId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
});
