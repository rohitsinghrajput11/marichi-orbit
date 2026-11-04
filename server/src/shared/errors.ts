export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);

export const validationError = (details: unknown, message = "Request validation failed") =>
  new AppError(400, "VALIDATION_ERROR", message, details);

export const unauthorized = (message = "Authentication required", code = "UNAUTHENTICATED") =>
  new AppError(401, code, message);

export const forbidden = (message = "You do not have permission to perform this action", reason?: string) =>
  new AppError(403, "FORBIDDEN", message, reason ? { reason } : undefined);

/** Used both for missing records and for records the caller may not know exist (concealment). */
export const notFound = (entity = "Resource") => new AppError(404, "NOT_FOUND", `${entity} not found`);

export const conflict = (message: string, details?: unknown) => new AppError(409, "CONFLICT", message, details);

/** Business rule violation on a syntactically valid request. */
export const unprocessable = (message: string, code = "BUSINESS_RULE_VIOLATION", details?: unknown) =>
  new AppError(422, code, message, details);

export const tooManyRequests = (message = "Too many requests") => new AppError(429, "RATE_LIMITED", message);

export const notImplemented = (message: string, code = "NOT_CONFIGURED") => new AppError(501, code, message);

export function isDuplicateKeyError(err: unknown): err is { code: number; keyValue?: Record<string, unknown> } {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}
