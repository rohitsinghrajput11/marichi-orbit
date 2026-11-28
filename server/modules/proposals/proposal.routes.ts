import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./proposal.controller.js";
import * as schema from "./proposal.validation.js";

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.LINK_RATE_LIMIT ?? 60), standardHeaders: true, legacyHeaders: false });

export const publicProposalRoutes = Router();

publicProposalRoutes.get("/proposals/:token", limiter, controller.publicView);
publicProposalRoutes.get("/proposals/:token/pdf", limiter, controller.publicPdf);
publicProposalRoutes.get("/proposals/:token/signed-pdf", limiter, controller.publicSignedPdf);
publicProposalRoutes.post("/proposals/:token/accept", limiter, validate(schema.acceptSchema), controller.accept);
publicProposalRoutes.post("/proposals/:token/decline", limiter, validate(schema.declineSchema), controller.decline);

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listSchema, "query"), controller.list);
router.post("/", validate(schema.createSchema), controller.create);
router.get("/:proposalId", controller.get);
router.patch("/:proposalId", validate(schema.updateSchema), controller.update);
router.delete("/:proposalId", controller.remove);
router.post("/:proposalId/send", validate(schema.sendSchema), controller.send);
router.post("/:proposalId/status", validate(schema.statusSchema), controller.setStatus);
router.post("/:proposalId/convert", controller.convert);
router.get("/:proposalId/pdf", controller.download);
router.get("/:proposalId/signed-pdf", controller.signedPdf);

export default router;
