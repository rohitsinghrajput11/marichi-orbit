"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { QrCode } from "@/components/qr-code";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api, saveTokens, type Tokens } from "@/lib/api";
import { useAction } from "@/lib/use-api";

type LoginResult = Partial<Tokens> & { mfaRequired?: boolean; mfaSetupRequired?: boolean; mfaToken?: string };

type Step = "credentials" | "client-email" | "client-otp" | "verify" | "setup" | "recovery";

export default function LoginPage() {
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [providers, setProviders] = useState<string[]>([]);
  const { busy, error, setError, run } = useAction();

  const finish = (tokens: Tokens) => {
    saveTokens(tokens);
    window.location.href = "/dashboard";
  };

  const handleResult = async (res: LoginResult) => {
    if (res.accessToken) return finish(res as Tokens);
    setMfaToken(res.mfaToken ?? "");
    if (res.mfaSetupRequired) {
      setSetup(await api("/auth/mfa/setup", { body: { mfaToken: res.mfaToken } }));
      setStep("setup");
    } else {
      setStep("verify");
    }
  };

  useEffect(() => {
    api<{ providers: string[] }>("/auth/sso/providers")
      .then((res) => setProviders(res.providers))
      .catch(() => setProviders([]));
    const params = new URLSearchParams(window.location.search);
    const ssoCode = params.get("sso");
    const ssoError = params.get("ssoError");
    if (ssoCode || ssoError) window.history.replaceState(null, "", "/login");
    if (ssoError) setError(ssoError);
    if (ssoCode) run(async () => handleResult(await api<LoginResult>("/auth/sso/exchange", { body: { code: ssoCode } })));
  }, []);

  const login = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => handleResult(await api<LoginResult>("/auth/login", { body: { email, password } })));
  };

  const verify = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => finish(await api<Tokens>("/auth/mfa/verify", { body: { mfaToken, code: code.trim() } })));
  };

  const requestClientOtp = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/auth/client/request-otp", { body: { email } });
      setStep("client-otp");
    });
  };

  const verifyClientOtp = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => finish(await api<Tokens>("/auth/client/verify-otp", { body: { email, code: code.trim() } })));
  };

  const enable = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<Tokens & { recoveryCodes: string[] }>("/auth/mfa/enable", { body: { mfaToken, code: code.trim() } });
      saveTokens(res);
      setRecoveryCodes(res.recoveryCodes);
      setStep("recovery");
    });
  };

  if (step === "verify") {
    return (
      <AuthCard title="Two-factor authentication" subtitle="Enter the 6-digit code from your authenticator app, or a recovery code.">
        <form onSubmit={verify} className="space-y-4">
          <Field label="Code">
            <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
          </Field>
          <ErrorText error={error} />
          <Button className="w-full" disabled={busy}>
            {busy ? "Verifying…" : "Verify"}
          </Button>
          <button type="button" className="w-full text-center text-muted hover:text-foreground cursor-pointer" onClick={() => setStep("credentials")}>
            Back to sign in
          </button>
        </form>
      </AuthCard>
    );
  }

  if (step === "client-email" || step === "client-otp") {
    return (
      <AuthCard title="Client sign in" subtitle={step === "client-otp" ? "Enter the one-time code sent to your email." : "We will email you a one-time login code."}>
        <form onSubmit={step === "client-otp" ? verifyClientOtp : requestClientOtp} className="space-y-4">
          <Field label="Email">
            <Input type="email" autoFocus={step === "client-email"} value={email} onChange={(e) => setEmail(e.target.value)} required disabled={step === "client-otp"} />
          </Field>
          {step === "client-otp" && <Field label="One-time code"><Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required /></Field>}
          <ErrorText error={error} />
          <Button className="w-full" disabled={busy}>{busy ? "Working…" : step === "client-otp" ? "Sign in" : "Email me a code"}</Button>
          <button type="button" className="w-full text-center text-muted hover:text-foreground cursor-pointer" onClick={() => setStep("credentials")}>Back to sign in</button>
        </form>
      </AuthCard>
    );
  }

  if (step === "setup" && setup) {
    return (
      <AuthCard title="Set up two-factor authentication" subtitle="Your role requires an authenticator app. Scan the code, then enter the 6-digit code it shows.">
        <form onSubmit={enable} className="space-y-4">
          <div className="flex justify-center rounded-md border bg-white p-3">
            <QrCode value={setup.otpauthUrl} />
          </div>
          <div className="rounded-md bg-surface-2 px-3 py-2 text-xs">
            <div className="text-muted">Or enter this key manually</div>
            <div className="mt-0.5 break-all font-mono">{setup.secret}</div>
          </div>
          <Field label="Code">
            <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required />
          </Field>
          <ErrorText error={error} />
          <Button className="w-full" disabled={busy}>
            {busy ? "Enabling…" : "Enable and continue"}
          </Button>
        </form>
      </AuthCard>
    );
  }

  if (step === "recovery") {
    return (
      <AuthCard title="Save your recovery codes" subtitle="Each code works once if you lose your authenticator. They won't be shown again.">
        <div className="grid grid-cols-2 gap-2 rounded-md bg-surface-2 p-3 font-mono text-sm">
          {recoveryCodes.map((c) => (
            <div key={c}>{c}</div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => navigator.clipboard.writeText(recoveryCodes.join("\n"))}>
            Copy
          </Button>
          <Button className="flex-1" onClick={() => (window.location.href = "/dashboard")}>
            Continue
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your Marichi Orbit account.">
      <form onSubmit={login} className="space-y-4">
        <Field label="Email">
          <Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="text-[12.5px] font-medium text-foreground/85">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs text-muted hover:text-foreground">
              Forgot password?
            </Link>
          </div>
          <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        <ErrorText error={error} />
        <Button variant="accent" className="h-10 w-full font-semibold shadow-xs" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <button type="button" className="w-full text-center text-xs text-muted hover:text-foreground cursor-pointer" onClick={() => setStep("client-email")}>
          Sign in as a client with email OTP
        </button>
        {providers.length > 0 && (
          <>
            <div className="flex items-center gap-3 text-xs text-muted">
              <div className="h-px flex-1 bg-border" />
              or
              <div className="h-px flex-1 bg-border" />
            </div>
            {providers.map((p) => (
              <a key={p} href={`/api/v1/auth/sso/${p}`} className="block">
                <Button type="button" variant="secondary" className="h-10 w-full">
                  Continue with {p === "google" ? "Google" : "Microsoft"}
                </Button>
              </a>
            ))}
          </>
        )}
      </form>
    </AuthCard>
  );
}
