import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./rate-card.controller.js";
import * as schema from "./rate-card.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listRateCardsSchema, "query"), controller.listRateCards);
router.post("/", validate(schema.createRateCardSchema), controller.createRateCard);
router.get("/:rateCardId", controller.getRateCard);
router.patch("/:rateCardId", validate(schema.updateRateCardSchema), controller.updateRateCard);
router.post("/:rateCardId/approve", controller.approveRateCard);
router.post("/:rateCardId/discard-change", controller.discardRateChange);
router.post("/:rateCardId/retire", controller.retireRateCard);

export default router;
