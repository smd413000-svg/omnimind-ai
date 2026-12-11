export type WaitlistEntry = {
  email: string;
  joinedAt: number;
};

const STORAGE_KEY = "omnimind_pro_waitlist_v1";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string) {
  return EMAIL_PATTERN.test(value.trim());
}

export function getWaitlistEntry(): WaitlistEntry | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) return null;

    const data = JSON.parse(raw) as { email?: unknown; joinedAt?: unknown };

    if (typeof data.email !== "string" || !isValidEmail(data.email)) return null;

    return {
      email: data.email,
      joinedAt:
        typeof data.joinedAt === "number" && Number.isFinite(data.joinedAt)
          ? data.joinedAt
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveWaitlistEntry(email: string): WaitlistEntry {
  const entry: WaitlistEntry = {
    email: email.trim(),
    joinedAt: Date.now(),
  };

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entry));

  return entry;
}
