import { z } from "zod";

export const updateOrganizationSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  logoUrl: z.url().optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #f06a6a").optional(),
  timeZone: z.string().max(60).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  workingDays: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
  holidays: z.array(z.object({ date: z.coerce.date(), name: z.string().min(1).max(120) })).max(100).optional(),
  sessionIdleTimeoutMinutes: z.number().int().min(5).max(1440).optional(),
  mfaRequiredRoles: z.array(z.string()).optional(),
  budgetAlertThresholds: z.array(z.number().int().min(1).max(200)).max(5).optional(),
  crApprovalLimits: z.object({ AM: z.number().min(0), PG: z.number().min(0), FN: z.number().min(0) }).optional(),
  executiveCrThreshold: z.number().min(0).optional(),
  requireSubtasksDoneForDone: z.boolean().optional(),
  requireAcceptanceCriteriaForDone: z.boolean().optional(),
  orgAdminCanManageRoles: z.boolean().optional(),
  orgAdminCanViewBudgets: z.boolean().optional(),
  chatNotifications: z
    .object({
      slackWebhookUrl: z.string().max(500).nullable().optional(),
      teamsWebhookUrl: z.string().max(1000).nullable().optional(),
      events: z.array(z.string().max(40)).max(20).optional(),
    })
    .optional(),
  invoiceDetails: z
    .object({
      address: z.string().max(1000).optional(),
      taxId: z.string().max(60).optional(),
      bankDetails: z.string().max(2000).optional(),
      defaultTaxPercent: z.number().min(0).max(100).optional(),
      paymentTermsDays: z.number().int().min(0).max(365).optional(),
    })
    .optional(),
  customFields: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z][a-zA-Z0-9_]{1,39}$/),
        label: z.string().min(1).max(80),
        type: z.enum(["text", "number", "date", "dropdown", "user", "checkbox"]),
        options: z.array(z.string()).optional(),
        projectType: z.enum(["product", "service", "both"]).optional(),
        entity: z.enum(["project", "work_item"]).optional(),
        required: z.boolean().optional(),
      })
    )
    .max(100)
    .optional(),
});
