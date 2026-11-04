import { z } from "zod";
import { money } from "../../middleware/validate.middleware.js";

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

export const createContractSchema = z.object({
  contractId: z.string().min(1).max(60),
  title: z.string().min(1).max(200),
  value: money.optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  billingModel: z.enum(["fixed_price", "time_and_material", "retainer", "milestone_based"]).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(["draft", "active", "expired", "terminated"]).optional(),
  fileUrl: z.url().max(2000).optional(),
});

export const updateContractSchema = createContractSchema.partial();
