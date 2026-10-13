import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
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

    let version = 1;
    if (data.previousVersionId) {
      const previous = await Attachment.findOne({ _id: data.previousVersionId, projectId: project._id, deletedAt: null }).lean();
      if (!previous) throw new HttpError(400, "Previous version not found");
      version = previous.version + 1;
    }

    const attachment = await Attachment.create({
      fileName: path.basename(file.originalname).replace(/[^\w.\- ]/g, "_"),
      storageKey: file.filename,
      fileType: file.mimetype,
      size: file.size,
      version,
      previousVersionId: data.previousVersionId,
      visibility,
      uploadedBy: user.id,
      orgId: user.orgId,
      projectId: project._id,
      workItemId: workItem?._id,
    });
    const { storageKey, ...safe } = attachment.toObject();
    return safe;
  } catch (err) {
    await unlink(file.path).catch(() => undefined);
    throw err;
  }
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
  return Attachment.find(filter).populate("uploadedBy", "name").sort({ createdAt: -1 }).lean();
}

export async function getDownload(user: AuthUser, attachmentId: string) {
  const { attachment, project } = await loadAttachment(user, attachmentId);
  await recordAudit({ user, action: "file.downloaded", entityType: "Attachment", entityId: attachment._id, projectId: project._id });
  return { filePath: path.join(UPLOAD_DIR, path.basename(attachment.storageKey)), fileName: attachment.fileName, fileType: attachment.fileType };
}

export async function getVersions(user: AuthUser, attachmentId: string) {
  const { attachment } = await loadAttachment(user, attachmentId);
  const versions = [];
  let current: any = attachment;
  while (current) {
    const { storageKey, ...safe } = current;
    versions.push(safe);
    current = current.previousVersionId ? await Attachment.findById(current.previousVersionId).lean() : null;
  }
  return versions;
}

export async function deleteAttachment(user: AuthUser, attachmentId: string) {
  const { attachment, project } = await loadAttachment(user, attachmentId);
  if (attachment.uploadedBy.toString() !== user.id) await authorize(user, "file.delete.any", { project });
  await Attachment.updateOne({ _id: attachment._id }, { deletedAt: new Date() });
  await recordAudit({ user, action: "file.deleted", entityType: "Attachment", entityId: attachment._id, projectId: project._id });
}
