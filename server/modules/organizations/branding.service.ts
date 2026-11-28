import multer from "multer";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize } from "../roles/authorization.service.js";
import { Organization } from "./organization.model.js";

export const DEFAULT_BRAND = "#f06a6a";

export type Brand = { name: string; color: string; logo?: Buffer };

export const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 512 * 1024, files: 1 } });

function imageType(buffer: Buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  return null;
}

export async function branding(orgId: any): Promise<Brand> {
  const org = await Organization.findById(orgId).select("name brandColor +logo.data logo.contentType").lean();
  const data = (org as any)?.logo?.data;
  return { name: org?.name ?? "", color: org?.brandColor || DEFAULT_BRAND, logo: data ? Buffer.from(data.buffer ?? data) : undefined };
}

export async function uploadLogo(user: AuthUser, file?: Express.Multer.File) {
  await authorize(user, "org.settings.manage");
  if (!file) throw new HttpError(400, "Choose a PNG or JPG file");
  const type = imageType(file.buffer);
  if (!type) throw new HttpError(400, "The logo must be a PNG or JPG image");
  await Organization.updateOne({ _id: user.orgId }, { logo: { data: file.buffer, contentType: type, updatedAt: new Date() } });
  await recordAudit({ user, action: "org.logo_updated", entityType: "Organization", entityId: user.orgId });
  return { hasLogo: true };
}

export async function removeLogo(user: AuthUser) {
  await authorize(user, "org.settings.manage");
  await Organization.updateOne({ _id: user.orgId }, { $unset: { logo: 1 } });
  await recordAudit({ user, action: "org.logo_removed", entityType: "Organization", entityId: user.orgId });
  return { hasLogo: false };
}

export async function getLogo(user: AuthUser) {
  const org = await Organization.findById(user.orgId).select("+logo.data logo.contentType").lean();
  const logo = (org as any)?.logo;
  if (!logo?.data) throw new HttpError(404, "No logo");
  return { data: Buffer.from(logo.data.buffer ?? logo.data), contentType: logo.contentType };
}

export function tint(hex: string, amount: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;
