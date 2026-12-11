"use client";

import { useSyncExternalStore } from "react";
import { useHydrated } from "./hydration";
import {
  MASTER_PRO_KEY,
  PRO_STORAGE_KEY,
  type ProLicense,
  type ProSnapshot,
} from "./pro-license";

export type VerifyProResult =
  | { ok: true; license: ProLicense }
  | { ok: false; error: string };

const SERVER_SNAPSHOT: ProSnapshot = { active: false, license: null };

let cachedRaw: string | null | undefined;
let cached: ProSnapshot = SERVER_SNAPSHOT;
let storageBound = false;
const listeners = new Set<() => void>();

function isSource(value: unknown): value is ProLicense["source"] {
  return value === "master" || value === "gumroad";
}

function parse(raw: string | null): ProLicense | null {
  if (!raw) return null;

  try {
    const data = JSON.parse(raw) as Record<string, unknown>;

    if (typeof data.key !== "string" || !data.key.trim()) return null;
    if (!isSource(data.source)) return null;

    return {
      key: data.key.trim().slice(0, 200),
      activatedAt:
        typeof data.activatedAt === "number" &&
        Number.isFinite(data.activatedAt)
          ? data.activatedAt
          : 0,
      source: data.source,
      email:
        typeof data.email === "string"
          ? data.email.trim().slice(0, 200) || undefined
          : undefined,
      productName:
        typeof data.productName === "string"
          ? data.productName.trim().slice(0, 200) || undefined
          : undefined,
    };
  } catch {
    return null;
  }
}

export function getProSnapshot(): ProSnapshot {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;

  const raw = window.localStorage.getItem(PRO_STORAGE_KEY);

  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const license = parse(raw);
    cached = license ? { active: true, license } : SERVER_SNAPSHOT;
  }

  return cached;
}

function getServerProSnapshot() {
  return SERVER_SNAPSHOT;
}

/** Non-reactive check for event handlers such as export and share actions. */
export function isProActive() {
  return getProSnapshot().active;
}

function emit() {
  for (const listener of listeners) listener();
}

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;

  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== PRO_STORAGE_KEY) return;

    cachedRaw = "";
    emit();
  });
}

export function subscribePro(callback: () => void) {
  listeners.add(callback);
  bindStorage();

  return () => {
    listeners.delete(callback);
  };
}

/**
 * Reads Pro status after hydration so the first client render always matches
 * the server HTML (same pattern as usage and API-key stores).
 */
export function usePro(): ProSnapshot {
  const snapshot = useSyncExternalStore(
    subscribePro,
    getProSnapshot,
    getServerProSnapshot,
  );
  const hydrated = useHydrated();

  return hydrated ? snapshot : SERVER_SNAPSHOT;
}

export function activateProLicense(license: ProLicense) {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(PRO_STORAGE_KEY, JSON.stringify(license));
  cachedRaw = "";
  emit();
}

export function deactivateProLicense() {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(PRO_STORAGE_KEY);
  cachedRaw = "";
  emit();
}

/**
 * Accepts the built-in demo key instantly, otherwise verifies the key with
 * Gumroad through the server route (which keeps the product ID private and
 * avoids browser CORS limits).
 */
export async function verifyProKey(rawKey: string): Promise<VerifyProResult> {
  const key = rawKey.trim();

  if (!key) {
    return { ok: false, error: "Enter your license key first." };
  }

  if (key.toUpperCase() === MASTER_PRO_KEY) {
    return {
      ok: true,
      license: {
        key: MASTER_PRO_KEY,
        activatedAt: Date.now(),
        source: "master",
      },
    };
  }

  try {
    const response = await fetch("/api/license/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    const payload = (await response.json().catch(() => null)) as
      | {
          valid?: unknown;
          error?: unknown;
          email?: unknown;
          productName?: unknown;
        }
      | null;

    if (!response.ok || payload?.valid !== true) {
      return {
        ok: false,
        error:
          typeof payload?.error === "string"
            ? payload.error
            : "That license key could not be verified. Check it and try again.",
      };
    }

    return {
      ok: true,
      license: {
        key,
        activatedAt: Date.now(),
        source: "gumroad",
        email:
          typeof payload.email === "string" ? payload.email : undefined,
        productName:
          typeof payload.productName === "string"
            ? payload.productName
            : undefined,
      },
    };
  } catch {
    return {
      ok: false,
      error:
        "Could not reach the license server. Check your connection and try again.",
    };
  }
}
