"use client";

import { FormEvent, useEffect, useState } from "react";
import { account } from "@/lib/appwrite";
import { clearBridgeSession } from "@/lib/bridge";
import Protected from "@/components/Protected";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Car } from "@/lib/types";

type SessionUser = {
  $id: string;
  name: string;
  email: string;
};

type CarDraft = {
  brand: string;
  model: string;
  nickname: string;
};

function emptyDraft(): CarDraft {
  return { brand: "", model: "", nickname: "" };
}

export default function SettingsPage() {
  return (
    <Protected>
      <SettingsInner />
    </Protected>
  );
}

function SettingsInner() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [carsBusy, setCarsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [draft, setDraft] = useState<CarDraft>(emptyDraft());
  const [editingId, setEditingId] = useState<string | null>(null);

  async function loadData() {
    const [meRes, carsRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/cars"),
    ]);

    if (meRes.ok) {
      const me = (await meRes.json()) as { user: SessionUser };
      setUser(me.user);
      setName(me.user.name || "");
      setEmail(me.user.email || "");
    }

    if (carsRes.ok) {
      const carData = (await carsRes.json()) as { documents: Car[] };
      setCars(carData.documents);
    }
  }

  useEffect(() => {
    loadData().catch(() => setMessage("Failed to load settings."));
  }, []);

  async function onProfileSubmit(e: FormEvent) {
    e.preventDefault();
    setProfileBusy(true);
    setMessage(null);

    const res = await fetch("/api/settings/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        currentPassword: emailPassword || undefined,
      }),
    });

    setProfileBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({ error: "Failed to update profile" }))) as {
        error?: string;
      };
      setMessage(data.error ?? "Failed to update profile.");
      return;
    }

    setEmailPassword("");
    setMessage("Profile updated.");
    await loadData();
  }

  async function onPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setPasswordBusy(true);
    setMessage(null);

    const res = await fetch("/api/settings/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    setPasswordBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({ error: "Failed to update password" }))) as {
        error?: string;
      };
      setMessage(data.error ?? "Failed to update password.");
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setMessage("Password updated.");
  }

  async function logoutCurrent() {
    try {
      await account.deleteSession("current");
    } catch {
      // ignore
    }
    await clearBridgeSession();
    window.location.href = "/login";
  }

  async function logoutAll() {
    await account.deleteSessions();
    await clearBridgeSession();
    window.location.href = "/login";
  }

  async function createCar(e: FormEvent) {
    e.preventDefault();
    setCarsBusy(true);
    setMessage(null);

    const res = await fetch("/api/cars", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });

    setCarsBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({ error: "Failed to create car" }))) as {
        error?: string;
      };
      setMessage(data.error ?? "Failed to create car.");
      return;
    }

    setDraft(emptyDraft());
    setMessage("Car created.");
    await loadData();
  }

  function startEdit(car: Car) {
    setEditingId(car.$id);
    setDraft({
      brand: car.brand,
      model: car.model,
      nickname: car.nickname ?? "",
    });
  }

  async function saveEdit() {
    if (!editingId) return;
    setCarsBusy(true);
    setMessage(null);

    const res = await fetch(`/api/cars/${editingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });

    setCarsBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({ error: "Failed to update car" }))) as {
        error?: string;
      };
      setMessage(data.error ?? "Failed to update car.");
      return;
    }

    setEditingId(null);
    setDraft(emptyDraft());
    setMessage("Car updated.");
    await loadData();
  }

  async function deleteCar(carId: string) {
    const confirmed = window.confirm("Delete this car? You can only delete cars without logs.");
    if (!confirmed) return;

    setCarsBusy(true);
    setMessage(null);
    const res = await fetch(`/api/cars/${carId}`, { method: "DELETE" });
    setCarsBusy(false);

    if (!res.ok) {
      const data = (await res.json().catch(() => ({ error: "Failed to delete car" }))) as {
        error?: string;
      };
      setMessage(data.error ?? "Failed to delete car.");
      return;
    }

    setMessage("Car deleted.");
    await loadData();
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-balance">Account Settings</h1>
        <p className="text-sm text-neutral-600">
          Manage profile, password, sessions, and your cars.
        </p>
      </header>

      {message ? (
        <p className="rounded-md border bg-neutral-50 px-3 py-2 text-sm" aria-live="polite">
          {message}
        </p>
      ) : null}

      <Card className="p-5 space-y-4">
        <h2 className="text-lg font-medium">Profile</h2>
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onProfileSubmit}>
          <div>
            <Label htmlFor="profile-name">Display Name</Label>
            <Input
              id="profile-name"
              name="profile-name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="profile-email">Email</Label>
            <Input
              id="profile-email"
              name="profile-email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="profile-email-password">Current Password (required when changing email)</Label>
            <Input
              id="profile-email-password"
              name="profile-email-password"
              type="password"
              autoComplete="current-password"
              value={emailPassword}
              onChange={(event) => setEmailPassword(event.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? "Saving…" : "Save Profile"}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="text-lg font-medium">Password</h2>
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onPasswordSubmit}>
          <div>
            <Label htmlFor="current-password">Current Password</Label>
            <Input
              id="current-password"
              name="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="new-password">New Password</Label>
            <Input
              id="new-password"
              name="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={passwordBusy}>
              {passwordBusy ? "Updating…" : "Update Password"}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="text-lg font-medium">Sessions</h2>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={logoutCurrent}>
            Log Out Current Session
          </Button>
          <Button type="button" variant="destructive" onClick={logoutAll}>
            Log Out All Sessions
          </Button>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="text-lg font-medium">Cars</h2>

        <form className="grid gap-3 md:grid-cols-4" onSubmit={createCar}>
          <div>
            <Label htmlFor="car-brand">Brand</Label>
            <Input
              id="car-brand"
              name="car-brand"
              value={draft.brand}
              onChange={(event) => setDraft((prev) => ({ ...prev, brand: event.target.value }))}
              required
            />
          </div>
          <div>
            <Label htmlFor="car-model">Model</Label>
            <Input
              id="car-model"
              name="car-model"
              value={draft.model}
              onChange={(event) => setDraft((prev) => ({ ...prev, model: event.target.value }))}
              required
            />
          </div>
          <div>
            <Label htmlFor="car-nickname">Nickname</Label>
            <Input
              id="car-nickname"
              name="car-nickname"
              value={draft.nickname}
              onChange={(event) => setDraft((prev) => ({ ...prev, nickname: event.target.value }))}
            />
          </div>
          <div className="flex items-end">
            {editingId ? (
              <div className="flex w-full gap-2">
                <Button
                  type="button"
                  onClick={saveEdit}
                  disabled={carsBusy}
                  className="min-w-0 flex-1"
                >
                  Save
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingId(null);
                    setDraft(emptyDraft());
                  }}
                  className="min-w-0 flex-1"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button type="submit" disabled={carsBusy} className="w-full">
                Add Car
              </Button>
            )}
          </div>
        </form>

        <div className="space-y-2">
          {cars.length === 0 ? (
            <p className="text-sm text-neutral-600">No cars yet.</p>
          ) : (
            cars.map((car) => (
              <div key={car.$id} className="flex items-center justify-between rounded-md border p-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">
                    {[car.brand, car.model].filter(Boolean).join(" ")}
                  </p>
                  <p className="text-sm text-neutral-600 truncate">
                    {car.nickname ? `Nickname: ${car.nickname}` : "No nickname"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => startEdit(car)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => deleteCar(car.$id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <p className="text-xs text-neutral-500">
        Signed in as {user?.email ?? "unknown"}
      </p>
    </div>
  );
}
