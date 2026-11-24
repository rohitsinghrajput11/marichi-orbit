import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import * as controller from "./portal.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/home", controller.home);
router.get("/invoices/:invoiceId/pdf", controller.invoicePdf);

export default router;
