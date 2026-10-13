"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { QrCode } from "@/components/qr-code";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api, saveTokens, type Tokens } from "@/lib/api";
import { useAction } from "@/lib/use-api";

type LoginResult = Partial<Tokens> & { mfaRequired?: boolean; mfaSetupRequired?: boolean; mfaToken?: string };

type Step = "credentials" | "verify" | "setup" | "recovery";

export default function LoginPage() {
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const { busy, error, run } = useAction();

  const finish = (tokens: Tokens) => {
    saveTokens(tokens);
    window.location.href = "/dashboard";
  };

  const login = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<LoginResult>("/auth/login", { body: { email, password } });
      if (res.accessToken) return finish(res as Tokens);
      setMfaToken(res.mfaToken ?? "");
      if (res.mfaSetupRequired) {
        setSetup(await api("/auth/mfa/setup", { body: { mfaToken: res.mfaToken } }));
        setStep("setup");
      } else {
        setStep("verify");
      }
    });
  };

  const verify = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => finish(await api<Tokens>("/auth/mfa/verify", { body: { mfaToken, code: code.trim() } })));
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
    <AuthCard title="Sign in" subtitle="Welcome back to Marichi Orbit">
      <form onSubmit={login} className="space-y-4">
        <Field label="Email">
          <Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <ErrorText error={error} />
        <Button className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <div className="text-center">
          <Link href="/forgot-password" className="text-muted hover:text-foreground">
            Forgot password?
          </Link>
        </div>
      </form>
    </AuthCard>
  );
}
