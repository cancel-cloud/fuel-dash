// src/components/Protected.tsx
"use client";

import { useEffect, useState } from "react";
import { account } from "@/lib/appwrite";
import { syncBridgeSession } from "@/lib/bridge";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Protected({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  async function checkSession() {
    setStatus("loading");
    try {
      await account.get();
      await syncBridgeSession();
      setStatus("ok");
    } catch {
      setStatus("error");
    }
  }

  useEffect(() => {
    checkSession().catch(() => setStatus("error"));
  }, []);

  useEffect(() => {
    if (status === "error") {
      const timer = window.setTimeout(() => {
        router.replace("/login");
      }, 1200);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [status, router]);

  if (status === "loading") {
    return (
      <Card className="p-6 space-y-4" aria-live="polite">
        <div className="h-5 w-40 rounded bg-neutral-200 animate-pulse" />
        <div className="h-4 w-full rounded bg-neutral-100 animate-pulse" />
        <div className="h-4 w-3/4 rounded bg-neutral-100 animate-pulse" />
      </Card>
    );
  }

  if (status === "error") {
    return (
      <Card className="p-6 space-y-4" aria-live="polite">
        <p className="text-sm text-red-700">
          Session check failed. You are being redirected to login.
        </p>
        <Button type="button" variant="outline" onClick={() => checkSession()}>
          Retry Session Check
        </Button>
      </Card>
    );
  }

  return <>{children}</>;
}
