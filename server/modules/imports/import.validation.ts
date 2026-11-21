import { z } from "zod";

export const importSchema = z
  .object({
    csv: z.string().max(2_000_000).optional(),
    xlsx: z.string().min(1).max(4_000_000).optional(),
    dryRun: z.boolean().default(true),
    sendInvites: z.boolean().default(true),
  })
  .refine((d) => d.csv || d.xlsx, "csv or xlsx is required");

export const templateSchema = z.object({
  kind: z.enum(["clients", "projects", "users"]),
});

export const exportSchema = z.object({
  kind: z.enum(["clients", "projects"]),
});
