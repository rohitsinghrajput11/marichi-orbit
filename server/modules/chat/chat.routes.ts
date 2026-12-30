import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import * as controller from "./chat.controller.js";
import { chatUpload } from "./chat.service.js";

const router = Router();
router.use(requireAuth);

router.get("/users", controller.listUsers);
router.get("/unread", controller.getUnread);
router.get("/", controller.listConversations);
router.post("/direct", controller.createDirect);
router.post("/group", controller.createGroup);
router.get("/:convId/messages", controller.getMessages);
router.post("/:convId/messages", controller.sendMessage);
router.post("/:convId/upload", chatUpload.single("file"), controller.uploadFile);
router.get("/:convId/files/:attachmentId", controller.serveFile);
router.post("/:convId/seen", controller.markSeen);
router.post("/:convId/typing", controller.setTyping);
router.get("/:convId/poll", controller.pollMessages);
router.get("/:convId/events", controller.streamEvents);

export default router;
