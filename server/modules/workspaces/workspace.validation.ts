import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  type: z.enum(["business_unit", "product_line", "client_portfolio", "other"]).optional(),
});

export const updateWorkspaceSchema = createWorkspaceSchema.partial().extend({
  financeVisibleToProgramManager: z.boolean().optional(),
});

export const listWorkspacesSchema = z.object({
  status: z.enum(["active", "archived"]).optional(),
});
