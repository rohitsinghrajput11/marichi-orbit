import { z } from "zod";

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export const clientOtpRequestSchema = z.object({ email: z.email() });
export const clientOtpVerifySchema = z.object({ email: z.email(), code: z.string().length(6) });

export const mfaVerifySchema = z.object({
  mfaToken: z.string().min(1),
  code: z.string().min(6).max(20),
});

export const mfaSetupSchema = z.object({
  mfaToken: z.string().optional(),
});

export const mfaEnableSchema = z.object({
  mfaToken: z.string().optional(),
  code: z.string().length(6),
});

export const mfaDisableSchema = z.object({
  code: z.string().length(6),
});

export const forgotPasswordSchema = z.object({
  email: z.email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(12),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(12),
  name: z.string().min(1).max(120).optional(),
});

export const ssoExchangeSchema = z.object({
  code: z.string().min(1).max(200),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});
