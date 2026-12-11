import crypto from "crypto";
import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Client } from "../clients/client.model.js";
import { Notification } from "../notifications/notification.model.js";
import { User } from "../users/user.model.js";

function verifySignature(rawBody: Buffer, header: string, secret: string): boolean {
  const parts: Record<string, string> = {};
  for (const part of header.split(",")) {
    const [k, v] = part.split("=");
    if (k && v) parts[k.trim()] = v.trim();
  }
  const t = parts["t"];
  const v1 = parts["v1"];
  if (!t || !v1) return false;
  const payload = `${t}.${rawBody.toString("utf8")}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
}

async function notifyOrgAdmins(orgId: mongoose.Types.ObjectId, title: string, message: string, entityId?: mongoose.Types.ObjectId) {
  const admins = await User.find({ orgId, status: "active", isExternal: false }).select("_id").lean();
  if (!admins.length) return;
  await Notification.insertMany(
    admins.map((u) => ({
      userId: u._id,
      orgId,
      title,
      message,
      type: "general",
      ...(entityId ? { entityId, entityType: "Client" } : {}),
    }))
  );
}

export async function handleOpsWebhook(req: Request, res: Response) {
  const secret = process.env.OPS_WEBHOOK_SECRET;
  if (!secret) {
    res.status(500).json({ message: "Webhook secret not configured" });
    return;
  }

  const sigHeader = req.headers["x-ops-signature"] as string | undefined;
  if (!sigHeader) {
    res.status(401).json({ message: "Missing signature" });
    return;
  }

  const rawBody = req.body as Buffer;
  if (!verifySignature(rawBody, sigHeader, secret)) {
    res.status(401).json({ message: "Invalid signature" });
    return;
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    res.status(400).json({ message: "Invalid JSON" });
    return;
  }

  const orgIdStr = process.env.OPS_ORG_ID;
  if (!orgIdStr) {
    res.status(500).json({ message: "OPS_ORG_ID not configured" });
    return;
  }
  const orgId = new mongoose.Types.ObjectId(orgIdStr);

  const { event, data } = payload;

  if (event === "lead.created" && data?.lead) {
    const lead = data.lead;
    const existing = await Client.findOne({ orgId, email: lead.email?.toLowerCase() }).lean();
    if (!existing) {
      const created = await Client.create({
        orgId,
        name: lead.name ?? "Unknown Lead",
        email: lead.email,
        billingAddress: lead.city,
      });
      await notifyOrgAdmins(
        orgId,
        "New lead from Marichi Ops",
        `${lead.name ?? "A lead"}${lead.email ? ` (${lead.email})` : ""}${lead.city ? ` from ${lead.city}` : ""} has been added as a client.`,
        created._id as mongoose.Types.ObjectId
      );
    }
  } else if (event === "lead.updated" && data?.lead) {
    const lead = data.lead;
    if (lead.email) {
      await notifyOrgAdmins(
        orgId,
        "Lead updated in Marichi Ops",
        `Lead ${lead.name ?? lead.email} moved to stage: ${lead.stage?.label ?? "unknown"}.`
      );
    }
  } else if (event === "followup.created" && data?.followup) {
    const f = data.followup;
    await notifyOrgAdmins(
      orgId,
      "Follow-up scheduled in Marichi Ops",
      `A follow-up has been created${f.lead?.name ? ` for ${f.lead.name}` : ""}.`
    );
  } else if (event === "demo.created" && data?.demo) {
    const d = data.demo;
    await notifyOrgAdmins(
      orgId,
      "Demo scheduled in Marichi Ops",
      `A demo has been scheduled${d.lead?.name ? ` for ${d.lead.name}` : ""}.`
    );
  }

  res.status(200).json({ received: true });
}
