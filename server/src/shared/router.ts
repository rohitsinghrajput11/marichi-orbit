import express, { type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import type { Principal } from "../modules/auth/principal.js";
import { authenticate } from "../middleware/authenticate.js";
import { unauthorized, validationError } from "./errors.js";
import { isPaged } from "./pagination.js";

type AnySchema = z.ZodType;
type Out<S> = S extends z.ZodType ? z.output<S> : Record<string, never>;

export interface HandlerContext<P, Q, B> {
  req: Request;
  res: Response;
  params: P;
  query: Q;
  body: B;
  /** The authenticated caller. Throws 401 when accessed on a public route without a session. */
  readonly principal: Principal;
}

export interface RouteSpec<P extends AnySchema | undefined, Q extends AnySchema | undefined, B extends AnySchema | undefined> {
  summary: string;
  description?: string;
  /** Defaults to "required". "mfa_enrollment" also admits sessions that must enrol 2FA first. */
  auth?: "required" | "none" | "optional" | "mfa_enrollment";
  /** Primary permission, for documentation (enforcement happens in services via the PDP). */
  permission?: string;
  params?: P;
  query?: Q;
  body?: B;
  /** Documented response payload schema (inside the `data` envelope). */
  response?: AnySchema;
  status?: 200 | 201 | 202 | 204;
  /** Extra middleware run before validation (rate limiters, multipart parsers). */
  middleware?: RequestHandler[];
  /** multipart/form-data uploads (for docs). */
  multipart?: { fileField: string; fields?: AnySchema };
  /** Response is a file / CSV written by the handler itself. */
  produces?: "application/json" | "text/csv" | "application/octet-stream";
  handler: (ctx: HandlerContext<Out<P>, Out<Q>, Out<B>>) => Promise<unknown> | unknown;
}

export interface RegisteredRoute {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  tag: string;
  spec: RouteSpec<AnySchema | undefined, AnySchema | undefined, AnySchema | undefined>;
}

export const routeRegistry: RegisteredRoute[] = [];

function formatIssues(error: z.ZodError, location: string) {
  return error.issues.map((i) => ({
    location,
    path: i.path.join("."),
    message: i.message,
    code: i.code,
  }));
}

function parsePart(schema: AnySchema | undefined, value: unknown, location: string) {
  if (!schema) return {};
  const result = schema.safeParse(value ?? {});
  if (!result.success) throw validationError(formatIssues(result.error, location));
  return result.data;
}

export class ApiRouter {
  readonly router = express.Router({ mergeParams: true });

  constructor(
    readonly basePath: string,
    readonly tag: string,
  ) {}

  private add(method: RegisteredRoute["method"], path: string, spec: RegisteredRoute["spec"]) {
    const fullPath = (this.basePath + path).replace(/\/$/, "") || "/";
    routeRegistry.push({ method, path: fullPath, tag: this.tag, spec });

    const authMode = spec.auth ?? "required";
    const chain: RequestHandler[] = [];
    if (authMode !== "none") chain.push(authenticate({ optional: authMode === "optional", allowMfaEnrollment: authMode === "mfa_enrollment" }));
    if (spec.middleware) chain.push(...spec.middleware);

    chain.push(async (req, res) => {
      const params = parsePart(spec.params, req.params, "params");
      const query = parsePart(spec.query, req.query, "query");
      const body = parsePart(spec.body, req.body, "body");
      const ctx = {
        req,
        res,
        params,
        query,
        body,
        get principal(): Principal {
          if (!req.principal) throw unauthorized();
          return req.principal;
        },
      } as HandlerContext<never, never, never>;
      const result = await spec.handler(ctx);
      if (res.headersSent) return;
      const status = spec.status ?? 200;
      if (status === 204) {
        res.status(204).end();
        return;
      }
      if (isPaged(result)) {
        res.status(status).json({ data: result.items, meta: result.meta });
        return;
      }
      res.status(status).json({ data: result ?? null });
    });

    this.router[method](path, ...chain);
  }

  get<P extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined>(
    path: string,
    spec: RouteSpec<P, Q, undefined>,
  ) {
    this.add("get", path, spec as RegisteredRoute["spec"]);
  }
  post<P extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, B extends AnySchema | undefined = undefined>(
    path: string,
    spec: RouteSpec<P, Q, B>,
  ) {
    this.add("post", path, spec as RegisteredRoute["spec"]);
  }
  put<P extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, B extends AnySchema | undefined = undefined>(
    path: string,
    spec: RouteSpec<P, Q, B>,
  ) {
    this.add("put", path, spec as RegisteredRoute["spec"]);
  }
  patch<P extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, B extends AnySchema | undefined = undefined>(
    path: string,
    spec: RouteSpec<P, Q, B>,
  ) {
    this.add("patch", path, spec as RegisteredRoute["spec"]);
  }
  delete<P extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, B extends AnySchema | undefined = undefined>(
    path: string,
    spec: RouteSpec<P, Q, B>,
  ) {
    this.add("delete", path, spec as RegisteredRoute["spec"]);
  }
}
