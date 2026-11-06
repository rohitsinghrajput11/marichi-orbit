"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/use-api";

export function AcceptInvitationForm() {
  const token = useSearchParams().get("token") ?? "";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<{ email: string; mfaSetupRequired: boolean } | null>(null);
  const { busy, error, setError, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords do not match");
    run(async () => setResult(await api("/auth/accept-invitation", { body: { token, password, ...(name ? { name } : {}) } })));
  };

  if (!token) {
    return (
      <AuthCard title="Invalid invitation" subtitle="This invitation link is missing its token. Ask your admin to resend it.">
        <Link href="/login" className="text-accent">
          Go to sign in
        </Link>
      </AuthCard>
    );
  }

  if (result) {
    return (
      <AuthCard title="You're all set" subtitle={`Your account ${result.email} is active.`}>
        {result.mfaSetupRequired && (
          <p className="mb-4 rounded-md bg-warning/10 px-3 py-2 text-warning">You&apos;ll be asked to set up an authenticator app when you sign in.</p>
        )}
        <Link href="/login" className="block">
          <Button className="w-full">Sign in</Button>
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Accept your invitation" subtitle="Set a password to activate your account.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Your name (optional)">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Password" hint="At least 12 characters">
          <Input type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Field label="Confirm password">
          <Input type="password" minLength={12} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        <ErrorText error={error} />
        <Button className="w-full" disabled={busy}>
          Activate account
        </Button>
      </form>
    </AuthCard>
  );
}
