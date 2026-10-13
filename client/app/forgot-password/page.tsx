"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/use-api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<{ message: string }>("/auth/forgot-password", { body: { email } });
      setMessage(res.message);
    });
  };

  return (
    <AuthCard title="Reset your password" subtitle="We'll send a reset link to your email.">
      {message ? (
        <div className="space-y-4">
          <p className="rounded-md bg-success/10 px-3 py-2 text-success">{message}</p>
          <Link href="/login" className="block text-center text-muted hover:text-foreground">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <ErrorText error={error} />
          <Button className="w-full" disabled={busy}>
            Send reset link
          </Button>
          <Link href="/login" className="block text-center text-muted hover:text-foreground">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthCard>
  );
}
