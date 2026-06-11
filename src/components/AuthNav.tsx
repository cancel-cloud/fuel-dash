"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Settings, LogOut, User2 } from "lucide-react";
import { account } from "@/lib/appwrite";
import { clearBridgeSession, syncBridgeSession } from "@/lib/bridge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type SessionUser = {
  $id: string;
  name?: string;
  email?: string;
};

export default function AuthNav() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me = await account.get();
        await syncBridgeSession();
        if (alive) {
          setUser({ $id: me.$id, name: me.name, email: me.email });
        }
      } catch {
        await clearBridgeSession();
        if (alive) {
          setUser(null);
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  async function signOut() {
    try {
      await account.deleteSession("current");
    } catch {
      // Ignore stale session errors.
    }
    await clearBridgeSession();
    window.location.href = "/login";
  }

  if (loading) {
    return (
      <Button variant="outline" size="sm" disabled>
        Loading…
      </Button>
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm font-medium hover:border-neutral-400 hover:text-neutral-900 transition-colors"
      >
        Log In
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Open account settings"
          className="rounded-md"
        >
          <Settings className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="flex items-center gap-2">
          <User2 className="size-4" aria-hidden="true" />
          <span className="min-w-0 truncate">{user.name || user.email || "Account"}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={signOut}>
          <LogOut className="size-4" aria-hidden="true" />
          Log Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
