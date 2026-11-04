import mongoose from "mongoose";
import { z } from "zod";

export const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i, "Must be a valid id")
  .meta({ description: "MongoDB ObjectId (24 hex characters)", example: "665f1c2e9b1e8a0012345678" });

export const toObjectId = (id: string) => new mongoose.Types.ObjectId(id);

/** Calendar date (YYYY-MM-DD) or ISO date-time, coerced to a Date. */
export const dateInput = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((v) => new Date(v))
  .meta({ description: "ISO 8601 date or date-time", example: "2026-11-02" });

/** Monetary amount as a decimal string, at most 2 decimal places, non-negative. */
export const moneyInput = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,13}(\.\d{1,2})?$/.test(v), "Must be a non-negative amount with at most 2 decimals")
  .meta({ description: "Decimal amount as a string", example: "125000.00" });

/** Signed monetary delta (change requests can reduce cost). */
export const signedMoneyInput = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^-?\d{1,13}(\.\d{1,2})?$/.test(v), "Must be an amount with at most 2 decimals")
  .meta({ description: "Signed decimal amount as a string", example: "-15000.00" });

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/, "Must be an ISO 4217 currency code")
  .meta({ example: "INR" });

export const hoursInput = z.number().min(0).max(100_000).multipleOf(0.01);

/** Query string booleans ("true"/"false"). */
export const queryBool = z.enum(["true", "false"]).transform((v) => v === "true");

/** Comma-separated query list, e.g. `status=todo,in_progress`. */
export const queryList = <T extends z.ZodType<string>>(item: T) =>
  z
    .string()
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(item).max(50));

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const idParams = (name: string) => z.object({ [name]: objectId });

/** Escape user text for safe use inside a MongoDB regex. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const sortQuery = <T extends string>(fields: readonly [T, ...T[]], fallback: T) =>
  z
    .string()
    .regex(/^-?[a-zA-Z.]+$/)
    .default(fallback)
    .transform((v, ctx) => {
      const desc = v.startsWith("-");
      const field = (desc ? v.slice(1) : v) as T;
      if (!fields.includes(field)) {
        ctx.addIssue({ code: "custom", message: `sort must be one of ${fields.join(", ")} (prefix - for desc)` });
        return z.NEVER;
      }
      return { [field]: desc ? -1 : 1 } as Record<string, 1 | -1>;
    });
