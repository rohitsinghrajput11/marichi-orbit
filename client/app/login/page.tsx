"use client";

import { ArrowLeft, KeyRound, Mail, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Input, cn } from "@/components/ui";
import { api, type Tokens } from "@/lib/api";
import { useAction } from "@/lib/use-api";

type Step = "credentials" | "client-email" | "client-otp";

export default function LoginPage() {
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [providers, setProviders] = useState<string[]>([]);
  const { busy, error, setError, run } = useAction();

  const finish = (_tokens?: Tokens) => {
    window.location.href = "/dashboard";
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
    run(async () => finish(await api<Tokens>("/auth/login", { body: { email, password } })));
  };

  const requestClientOtp = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email.trim()) {
      setError("Please enter your client email address.");
      return;
    }
    run(async () => {
      await api("/auth/client/request-otp", { body: { email: email.trim() } });
      setStep("client-otp");
    });
  };

  const verifyClientOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError("Please enter the 6-digit one-time code.");
      return;
    }
    run(async () => finish(await api<Tokens>("/auth/client/verify-otp", { body: { email: email.trim(), code: code.trim() } })));
  };

  const isClientPortal = step === "client-email" || step === "client-otp";

  const renderModeTabs = () => (
    <div className="mb-5 flex rounded-lg border border-border bg-surface-2/60 p-1">
      <button
        type="button"
        className={cn(
          "flex-1 rounded-md py-1.5 text-xs font-semibold transition-all cursor-pointer",
          !isClientPortal ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground",
        )}
        onClick={() => {
          setError(null);
          setStep("credentials");
        }}
      >
        Team Workspace
      </button>
      <button
        type="button"
        className={cn(
          "flex-1 rounded-md py-1.5 text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5",
          isClientPortal ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground",
        )}
        onClick={() => {
          setError(null);
          setStep("client-email");
        }}
      >
        <Sparkles className="size-3 text-accent" />
        Client Portal (OTP)
      </button>
    </div>
  );

  if (isClientPortal) {
    return (
      <AuthCard
        title={step === "client-otp" ? "Enter your one-time code" : "Client Portal Sign In"}
        subtitle={
          step === "client-otp"
            ? `We sent a 6-digit verification code to ${email}`
            : "Passwordless sign in for clients. Enter your email to receive an instant login code."
        }
      >
        {renderModeTabs()}

        {step === "client-email" ? (
          <form onSubmit={requestClientOtp} className="space-y-4">
            <Field label="Client work email">
              <div className="relative">
                <Mail className="absolute left-2.5 top-2.5 size-4 text-muted pointer-events-none" />
                <Input
                  className="pl-8"
                  type="email"
                  autoFocus
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </Field>

            <div className="rounded-lg bg-surface-2/60 border border-border p-3 text-xs text-muted leading-relaxed">
              New client? Once your project manager onboards your account, you can access your portal here anytime without remembering a password.
            </div>

            <ErrorText error={error} />

            <Button variant="accent" className="h-10 w-full font-semibold shadow-xs" disabled={busy}>
              {busy ? "Sending code…" : "Send 6-digit login code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyClientOtp} className="space-y-4">
            <Field label="6-Digit Verification Code">
              <div className="relative">
                <KeyRound className="absolute left-2.5 top-2.5 size-4 text-muted pointer-events-none" />
                <Input
                  className="pl-8 text-center font-mono text-base tracking-[0.25em]"
                  autoFocus
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  maxLength={6}
                  required
                />
              </div>
            </Field>

            <ErrorText error={error} />

            <Button variant="accent" className="h-10 w-full font-semibold shadow-xs" disabled={busy}>
              {busy ? "Verifying…" : "Sign in to Client Portal"}
            </Button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                className="text-muted hover:text-foreground cursor-pointer flex items-center gap-1"
                onClick={() => setStep("client-email")}
              >
                <ArrowLeft className="size-3" /> Change email
              </button>
              <button
                type="button"
                className="text-accent hover:underline cursor-pointer"
                disabled={busy}
                onClick={() => requestClientOtp()}
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your Marichi Orbit team workspace.">
      {renderModeTabs()}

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
