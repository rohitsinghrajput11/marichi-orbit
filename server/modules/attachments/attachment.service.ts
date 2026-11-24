import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import multer from "multer";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, can, loadVisibleProject } from "../roles/authorization.service.js";
import { loadWorkItem } from "../work-items/work-item.service.js";
import { Attachment } from "./attachment.model.js";

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? "storage/uploads");
const MAX_BYTES = 100 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".ppt", ".pptx", ".txt", ".md",
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".zip", ".json", ".xml", ".mp4", ".mov",
];

mkdirSync(UPLOAD_DIR, { recursive: true });

export const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, _file, cb) => cb(null, randomBytes(24).toString("hex")),
  }),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) return cb(new HttpError(400, `File type ${ext || "unknown"} is not allowed`));
    cb(null, true);
  },
});

async function resolveTarget(user: AuthUser, projectId: string, workItemId?: string) {
  if (workItemId) {
    const { workItem, project } = await loadWorkItem(user, workItemId);
    if (project._id.toString() !== projectId) throw new HttpError(400, "Work item does not belong to this project");
    return { project, workItem };
  }
  return { project: await loadVisibleProject(user, projectId), workItem: undefined };
}

export async function uploadAttachment(user: AuthUser, file: Express.Multer.File | undefined, data: any) {
  if (!file) throw new HttpError(400, "File is required");
  try {
    const { project, workItem } = await resolveTarget(user, data.projectId, data.workItemId);
    await authorize(user, "file.upload", workItem ? { project, workItem } : { project });

    let visibility = data.visibility ?? "internal";
    if (user.isExternal) visibility = "shared";
    else if (visibility === "shared") await authorize(user, "task.share", { project });

    const fileName = path.basename(file.originalname).replace(/[^\w.\- ]/g, "_");
    const previous = data.previousVersionId
      ? await Attachment.findOne({ _id: data.previousVersionId, projectId: project._id, deletedAt: null }).lean()
      : await Attachment.findOne({ projectId: project._id, workItemId: workItem?._id ?? null, fileName, deletedAt: null, isLatest: { $ne: false }, ...(user.isExternal ? { visibility: "shared" } : {}) }).lean();
    if (data.previousVersionId && !previous) throw new HttpError(400, "Previous version not found");
    if (previous && (previous.workItemId?.toString() ?? null) !== (workItem?._id.toString() ?? null)) throw new HttpError(400, "Previous version belongs to a different item");
    return await createVersion(user, file, { fileName, visibility: previous?.visibility ?? visibility, projectId: project._id, workItemId: workItem?._id }, previous);
  } catch (err) {
    await unlink(file.path).catch(() => undefined);
    throw err;
  }
}

async function createVersion(user: AuthUser, file: Express.Multer.File, base: Record<string, any>, previous: any) {
  const groupId = previous ? (previous.versionGroupId ?? previous._id) : new mongoose.Types.ObjectId();
  let version = 1;
  if (previous) {
    const latest = await Attachment.findOne({ $or: [{ versionGroupId: groupId }, { _id: groupId }] }).sort({ version: -1 }).lean();
    version = Math.max(previous.version, latest?.version ?? 0) + 1;
    await Attachment.updateMany({ $or: [{ versionGroupId: groupId }, { _id: groupId }, { _id: previous._id }] }, { isLatest: false, versionGroupId: groupId });
  }
  const attachment = await Attachment.create({
    ...base,
    storageKey: file.filename,
    fileType: file.mimetype,
    size: file.size,
    version,
    previousVersionId: previous?._id,
    versionGroupId: groupId,
    isLatest: true,
    uploadedBy: user.id,
    orgId: user.orgId,
  });
  if (previous) await recordAudit({ user, action: "file.version_uploaded", entityType: "Attachment", entityId: attachment._id, projectId: base.projectId, metadata: { version, previousVersionId: previous._id } });
  const { storageKey, ...safe } = attachment.toObject();
  return safe;
}

async function loadAttachment(user: AuthUser, attachmentId: string) {
  const attachment = await Attachment.findOne({ _id: attachmentId, orgId: user.orgId, deletedAt: null }).select("+storageKey").lean();
  if (!attachment) throw new HttpError(404, "Attachment not found");
  const { project, workItem } = await resolveTarget(user, attachment.projectId.toString(), attachment.workItemId?.toString());
  const target = workItem ? { project, workItem } : { project };
  if (!(await can(user, "file.download", target)) || (user.isExternal && attachment.visibility !== "shared")) {
    throw new HttpError(404, "Attachment not found");
  }
  return { attachment, project, workItem };
}

export async function listAttachments(user: AuthUser, projectId: string, workItemId?: string) {
  const { project, workItem } = await resolveTarget(user, projectId, workItemId);
  await authorize(user, "file.download", workItem ? { project, workItem } : { project });
  const filter: Record<string, any> = { projectId: project._id, deletedAt: null };
  filter.workItemId = workItem ? workItem._id : null;
  if (user.isExternal) filter.visibility = "shared";
  const files = await Attachment.find({ ...filter, isLatest: { $ne: false } }).populate("uploadedBy", "name").sort({ createdAt: -1 }).lean();
  const groups = files.map((f) => f.versionGroupId).filter(Boolean);
  const counts = new Map(
    (await Attachment.aggregate([{ $match: { ...filter, versionGroupId: { $in: groups } } }, { $group: { _id: "$versionGroupId", count: { $sum: 1 } } }])).map((c) => [c._id.toString(), c.count])
  );
  return files.map((f) => ({ ...f, versionCount: counts.get(f.versionGroupId?.toString() ?? "") ?? 1 }));
}

export async function uploadVersion(user: AuthUser, file: Express.Multer.File | undefined, attachmentId: string) {
  if (!file) throw new HttpError(400, "File is required");
  try {
    const { attachment, project, workItem } = await loadAttachment(user, attachmentId);
    await authorize(user, "file.upload", workItem ? { project, workItem } : { project });
    const fileName = path.basename(file.originalname).replace(/[^\w.\- ]/g, "_");
    return await createVersion(user, file, { fileName, visibility: attachment.visibility, projectId: project._id, workItemId: workItem?._id }, attachment);
  } catch (err) {
    await unlink(file.path).catch(() => undefined);
    throw err;
  }
}

export async function getDownload(user: AuthUser, attachmentId: string) {
  const { attachment, project } = await loadAttachment(user, attachmentId);
  await recordAudit({ user, action: "file.downloaded", entityType: "Attachment", entityId: attachment._id, projectId: project._id });
  return { filePath: path.join(UPLOAD_DIR, path.basename(attachment.storageKey)), fileName: attachment.fileName, fileType: attachment.fileType };
}

export async function getVersions(user: AuthUser, attachmentId: string) {
  const { attachment } = await loadAttachment(user, attachmentId);
  const groupId = attachment.versionGroupId ?? attachment._id;
  return Attachment.find({ $or: [{ versionGroupId: groupId }, { _id: groupId }], deletedAt: null, ...(user.isExternal ? { visibility: "shared" } : {}) })
    .populate("uploadedBy", "name")
    .sort({ version: -1 })
    .lean();
}

export async function deleteAttachment(user: AuthUser, attachmentId: string) {
  const { attachment, project } = await loadAttachment(user, attachmentId);
  if (attachment.uploadedBy.toString() !== user.id) await authorize(user, "file.delete.any", { project });
  await Attachment.updateOne({ _id: attachment._id }, { deletedAt: new Date(), deletedBy: user.id, isLatest: false });
  if (attachment.isLatest !== false && attachment.versionGroupId) {
    const next = await Attachment.findOne({ versionGroupId: attachment.versionGroupId, deletedAt: null }).sort({ version: -1 }).lean();
    if (next) await Attachment.updateOne({ _id: next._id }, { isLatest: true });
  }
  await recordAudit({ user, action: "file.deleted", entityType: "Attachment", entityId: attachment._id, projectId: project._id });
}
