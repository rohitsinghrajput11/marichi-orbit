"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/use-api";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, setError, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords do not match");
    run(async () => {
      await api("/auth/reset-password", { body: { token, password } });
      setDone(true);
    });
  };

  if (!token) {
    return (
      <AuthCard title="Invalid link" subtitle="This reset link is missing its token.">
        <Link href="/forgot-password" className="text-primary">
          Request a new link
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="At least 12 characters.">
      {done ? (
        <div className="space-y-4">
          <p className="rounded-md bg-success/10 px-3 py-2 text-success">Password updated. Sign in with your new password.</p>
          <Link href="/login" className="block text-center text-primary">
            Go to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password">
            <Input type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Field label="Confirm password">
            <Input type="password" minLength={12} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </Field>
          <ErrorText error={error} />
          <Button className="w-full" disabled={busy}>
            Update password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
