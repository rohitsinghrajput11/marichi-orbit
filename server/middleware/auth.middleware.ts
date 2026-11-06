import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Session } from "../modules/auth/session.model.js";
import { User } from "../modules/users/user.model.js";

export interface AuthUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  isExternal: boolean;
  clientId: string | null;
  isClientAdmin: boolean;
  department: string | null;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      validatedQuery?: any;
    }
  }
}

export const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-change-me";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const cookieToken = req.cookies?.["orbit.access"];
  const header = req.headers.authorization;
  const token = cookieToken ?? (header?.startsWith("Bearer ") ? header.slice(7) : null);
  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  let payload: { sub: string; sid: string; type: string };
  try {
    payload = jwt.verify(token, JWT_SECRET) as any;
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
  if (payload.type !== "access") {
    return res.status(401).json({ message: "Invalid token" });
  }

  const session = await Session.findById(payload.sid);
  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    return res.status(401).json({ message: "Session expired" });
  }
  const idleLimit = new Date(Date.now() - session.idleTimeoutMinutes * 60 * 1000);
  if (session.lastActivityAt < idleLimit) {
    session.revokedAt = new Date();
    await session.save();
    return res.status(401).json({ message: "Session timed out" });
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status !== "active") {
    return res.status(401).json({ message: "Account is not active" });
  }

  if (Date.now() - session.lastActivityAt.getTime() > 60 * 1000) {
    session.lastActivityAt = new Date();
    await session.save();
  }

  req.user = {
    id: user._id.toString(),
    orgId: user.orgId.toString(),
    name: user.name,
    email: user.email,
    isExternal: user.isExternal,
    clientId: user.clientId ? user.clientId.toString() : null,
    isClientAdmin: user.isClientAdmin,
    department: user.department ?? null,
    sessionId: session._id.toString(),
  };
  next();
}
