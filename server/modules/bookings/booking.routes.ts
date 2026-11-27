import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./booking.controller.js";
import * as schema from "./booking.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listSchema, "query"), controller.list);
router.post("/", validate(schema.createSchema), controller.create);
router.patch("/:bookingId", validate(schema.updateSchema), controller.update);
router.delete("/:bookingId", controller.remove);

export default router;
