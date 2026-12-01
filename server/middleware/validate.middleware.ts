import { unlink } from "node:fs/promises";
import type { NextFunction, Request, Response } from "express";
import { z, type ZodType } from "zod";

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(25),
});

export const money = z.union([z.string(), z.number()]).transform(String).refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Invalid amount");

export function validate(schema: ZodType, source: "body" | "query" | "params" = "body") {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const filePath = (req as any).file?.path;
      if (filePath) unlink(filePath).catch(() => {});
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    if (source === "query") {
      req.validatedQuery = result.data;
    } else {
      req[source] = result.data;
    }
    next();
  };
}
