import { z } from "zod";
import { money, objectId, pageQuery } from "../../middleware/validate.middleware.js";

const serviceDetails = z.object({
  sowId: z.string().min(1).max(60).optional(),
  contractValue: money.optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  billingModel: z.enum(["fixed_price", "time_and_material", "retainer", "milestone_based"]).optional(),
  budgetHours: z.number().min(0).optional(),
  budgetAmount: money.optional(),
  rateCardId: objectId.optional(),
});

const productDetails = z.object({
  productLine: z.string().min(1).max(120).optional(),
  releaseVersion: z.string().min(1).max(40).optional(),
  targetQuarter: z.string().regex(/^\d{4}-Q[1-4]$/, "Use YYYY-Q1..Q4").optional(),
  releaseCadence: z.string().max(60).optional(),
  roadmap: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        description: z.string().max(2000).optional(),
        quarter: z.string().max(10).optional(),
        status: z.enum(["planned", "in_progress", "done"]).optional(),
      })
    )
    .max(200)
    .optional(),
});

export const createProjectSchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().regex(/^[A-Z][A-Z0-9]{1,9}-\d{1,5}$/, "Use a code like PRD-001").optional(),
  type: z.enum(["product", "service"]),
  description: z.string().max(20000).optional(),
  workspaceId: objectId,
  clientId: objectId.optional(),
  ownerId: objectId.optional(),
  projectManagerId: objectId.optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  status: z.enum(["draft", "planned"]).optional(),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  restricted: z.boolean().optional(),
  templateId: objectId.optional(),
  customFields: z.record(z.string(), z.any()).optional(),
  serviceDetails: serviceDetails.optional(),
  productDetails: productDetails.optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(20000).optional(),
  clientId: objectId.optional(),
  ownerId: objectId.optional(),
  projectManagerId: objectId.optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).optional(),
  status: z.enum(["draft", "planned", "active", "on_hold", "completed", "cancelled"]).optional(),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  health: z.object({ status: z.enum(["on_track", "at_risk", "off_track", "completed", "delivered"]), reason: z.string().max(1000).optional() }).optional(),
  restricted: z.boolean().optional(),
  clientReports: z.boolean().optional(),
  customFields: z.record(z.string(), z.any()).optional(),
  wipLimits: z.partialRecord(z.enum(["backlog", "todo", "in_progress", "in_review", "blocked", "done"]), z.number().int().min(0).max(1000)).optional(),
  serviceDetails: serviceDetails.optional(),
  productDetails: productDetails.optional(),
});

export const changeTypeSchema = z.object({
  type: z.enum(["product", "service"]),
  reason: z.string().max(1000).optional(),
  clientId: objectId.optional(),
  serviceDetails: serviceDetails.optional(),
  productDetails: productDetails.optional(),
});

export const listProjectsSchema = pageQuery.extend({
  type: z.enum(["product", "service"]).optional(),
  status: z.enum(["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"]).optional(),
  health: z.enum(["on_track", "at_risk", "off_track", "completed", "delivered"]).optional(),
  workspaceId: objectId.optional(),
  clientId: objectId.optional(),
  search: z.string().max(100).optional(),
});

export const customFieldDefsSchema = z.object({
  type: z.enum(["product", "service"]),
});

export const cloneProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  code: z.string().regex(/^[A-Z][A-Z0-9]{1,9}-\d{1,5}$/).optional(),
});

export const addMemberSchema = z.object({
  userId: objectId,
  roleId: objectId,
  workItemId: objectId.optional(),
  expiresAt: z.coerce.date().optional(),
  reason: z.string().max(500).optional(),
});
