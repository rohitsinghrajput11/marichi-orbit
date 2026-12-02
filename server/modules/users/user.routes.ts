import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./user.controller.js";
import * as schema from "./user.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listUsersSchema, "query"), controller.listUsers);
router.get("/export", controller.exportUsers);
router.post("/invite", validate(schema.inviteUserSchema), controller.inviteUser);
router.post("/invite/bulk", validate(schema.bulkInviteSchema), controller.bulkInvite);
router.patch("/me", validate(schema.updateUserSchema), controller.updateMe);
router.get("/:userId", controller.getUser);
router.patch("/:userId", validate(schema.updateUserSchema), controller.updateUser);
router.post("/:userId/resend-invitation", controller.resendInvitation);
router.post("/:userId/force-password-reset", controller.forcePasswordReset);
router.post("/:userId/suspend", validate(schema.statusSchema), controller.suspendUser);
router.post("/:userId/activate", validate(schema.statusSchema), controller.activateUser);
router.post("/:userId/deactivate", validate(schema.statusSchema), controller.deactivateUser);
router.post("/:userId/revoke-sessions", controller.revokeSessions);

export default router;
