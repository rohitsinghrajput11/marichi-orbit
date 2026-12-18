import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./attachment.controller.js";
import { upload } from "./attachment.service.js";
import * as schema from "./attachment.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listSchema, "query"), controller.listAttachments);
router.post("/", upload.single("file"), validate(schema.uploadSchema), controller.uploadAttachment);
router.get("/:attachmentId/download", controller.downloadAttachment);
router.get("/:attachmentId/preview", controller.previewAttachment);
router.get("/:attachmentId/versions", controller.getVersions);
router.post("/:attachmentId/versions", upload.single("file"), controller.uploadVersion);
router.delete("/:attachmentId", controller.deleteAttachment);

export default router;
