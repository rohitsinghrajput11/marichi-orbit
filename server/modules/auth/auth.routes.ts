import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./auth.controller.js";
import * as schema from "./auth.validation.js";

const router = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT ?? 20), standardHeaders: true, legacyHeaders: false });
const refreshLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.REFRESH_RATE_LIMIT ?? 600), standardHeaders: true, legacyHeaders: false });

router.post("/login", authLimiter, validate(schema.loginSchema), controller.login);
router.post("/client/request-otp", authLimiter, validate(schema.clientOtpRequestSchema), controller.requestClientOtp);
router.post("/client/verify-otp", authLimiter, validate(schema.clientOtpVerifySchema), controller.verifyClientOtp);
router.post("/mfa/verify", authLimiter, validate(schema.mfaVerifySchema), controller.verifyMfa);
router.post("/mfa/setup", authLimiter, validate(schema.mfaSetupSchema), controller.setupMfa);
router.post("/mfa/enable", authLimiter, validate(schema.mfaEnableSchema), controller.enableMfa);
router.post("/me/mfa/setup", requireAuth, controller.setupMfa);
router.post("/me/mfa/enable", requireAuth, validate(schema.mfaEnableSchema), controller.enableMfa);
router.post("/me/mfa/disable", requireAuth, validate(schema.mfaDisableSchema), controller.disableMfa);
router.post("/refresh", refreshLimiter, controller.refresh);
router.post("/logout", requireAuth, controller.logout);
router.post("/logout-all", requireAuth, controller.logoutAll);
router.post("/forgot-password", authLimiter, validate(schema.forgotPasswordSchema), controller.forgotPassword);
router.post("/reset-password", authLimiter, validate(schema.resetPasswordSchema), controller.resetPassword);
router.post("/change-password", requireAuth, validate(schema.changePasswordSchema), controller.changePassword);
router.post("/accept-invitation", authLimiter, validate(schema.acceptInvitationSchema), controller.acceptInvitation);
router.get("/me", requireAuth, controller.me);
router.get("/sso/providers", controller.ssoProviders);
router.post("/sso/exchange", authLimiter, validate(schema.ssoExchangeSchema), controller.ssoExchange);
router.get("/sso/:provider", authLimiter, controller.ssoStart);
router.get("/sso/:provider/callback", authLimiter, controller.ssoCallback);

export default router;
