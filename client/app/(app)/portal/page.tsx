"use client";

import { AlertTriangle } from "lucide-react";
import { ClientHome } from "@/components/client-home";
import { ErrorText, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function PortalPage() {
  const { me, loading } = useAuth();

  if (loading) return <Spinner />;

  if (!me?.user.isExternal) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertTriangle className="mb-3 size-10 text-muted" />
        <p className="text-muted">The client portal is only accessible to external client accounts.</p>
      </div>
    );
  }

  return <ClientHome />;
}
