import { z } from "zod";

const contact = z.object({
  name: z.string().min(1).max(120),
  email: z.email().optional(),
  phone: z.string().max(40).optional(),
  title: z.string().max(100).optional(),
  isPrimary: z.boolean().optional(),
});

export const createClientSchema = z.object({
  name: z.string().min(1).max(200),
  companyName: z.string().max(200).optional(),
  email: z.email().optional(),
  billingAddress: z.string().max(1000).optional(),
  taxId: z.string().max(40).optional(),
  contacts: z.array(contact).max(50).optional(),
});

export const updateClientSchema = createClientSchema.partial().extend({
  status: z.enum(["active", "inactive"]).optional(),
});

export const listClientsSchema = z.object({
  status: z.enum(["active", "inactive"]).optional(),
});
