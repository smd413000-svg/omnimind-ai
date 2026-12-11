"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  Crown,
  Infinity as InfinityIcon,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { activateProLicense, usePro, verifyProKey } from "@/lib/pro";
import { useUserKeys } from "@/lib/user-keys";
import { Modal } from "./modal";

// TODO: Replace with your Gumroad product URL.
const PRO_CHECKOUT_URL = "https://gumroad.com";

type PricingModalProps = {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
};

type PlanCardProps = {
  name: string;
  badge?: ReactNode;
  price: string;
  priceNote: string;
  tagline: string;
  features: string[];
  cta: ReactNode;
  highlight?: boolean;
  icon: typeof Sparkles;
};

function PlanCard({
  name,
  badge,
  price,
  priceNote,
  tagline,
  features,
  cta,
  highlight = false,
  icon: Icon,
}: PlanCardProps) {
  return (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl border p-4",
        highlight
          ? "border-indigo-400/40 bg-[#101223] text-white shadow-[0_24px_70px_-30px_rgba(79,70,229,0.7)]"
          : "border-zinc-200/80 bg-white/80 dark:border-white/[0.09] dark:bg-white/[0.03]",
      )}
    >
      {badge ? (
        <span
          className={cn(
            "absolute -top-2.5 left-4 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em]",
            highlight
              ? "border-indigo-300/40 bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
              : "border-zinc-200/80 bg-white text-zinc-500 dark:border-white/[0.1] dark:bg-[#14151b] dark:text-zinc-400",
          )}
        >
          {badge}
        </span>
      ) : null}

      <div className="flex items-center gap-2">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg border",
            highlight
              ? "border-white/15 bg-white/[0.08] text-cyan-300"
              : "border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300",
          )}
        >
          <Icon className="size-4" strokeWidth={1.9} />
        </span>
        <div>
          <p
            className={cn(
              "text-[12.5px] font-semibold",
              highlight ? "text-white" : "text-zinc-800 dark:text-zinc-100",
            )}
          >
            {name}
          </p>
          <p
            className={cn(
              "text-[10.5px]",
              highlight ? "text-indigo-200/80" : "text-zinc-500 dark:text-zinc-400",
            )}
          >
            {tagline}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-end gap-1">
        <span
          className={cn(
            "text-[28px] font-semibold leading-none tracking-[-0.03em]",
            highlight ? "text-white" : "text-zinc-900 dark:text-white",
          )}
        >
          {price}
        </span>
        <span
          className={cn(
            "pb-0.5 text-[11px]",
            highlight ? "text-indigo-200/70" : "text-zinc-500 dark:text-zinc-400",
          )}
        >
          {priceNote}
        </span>
      </div>

      <ul className="mt-3 flex-1 space-y-1.5">
        {features.map((feature) => (
          <li
            className={cn(
              "flex items-start gap-1.5 text-[11.5px] leading-snug",
              highlight ? "text-indigo-50/90" : "text-zinc-600 dark:text-zinc-300",
            )}
            key={feature}
          >
            <Check
              className={cn(
                "mt-0.5 size-3 shrink-0",
                highlight ? "text-cyan-300" : "text-emerald-500 dark:text-emerald-400",
              )}
              strokeWidth={2.6}
            />
            {feature}
          </li>
        ))}
      </ul>

      <div className="mt-4">{cta}</div>
    </div>
  );
}

export function PricingModal({
  open,
  onClose,
  onOpenSettings,
}: PricingModalProps) {
  const keys = useUserKeys();
  const byokActive = Boolean(keys.gemini || keys.groq || keys.hf);
  const pro = usePro();
  const [licenseKey, setLicenseKey] = useState("");
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  async function activateLicense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (verifying) return;

    if (!licenseKey.trim()) {
      setLicenseError("Enter your license key first.");
      return;
    }

    setVerifying(true);
    setLicenseError(null);

    const result = await verifyProKey(licenseKey);

    setVerifying(false);

    if (!result.ok) {
      setLicenseError(result.error);
      return;
    }

    activateProLicense(result.license);
    setLicenseKey("");
  }

  return (
    <Modal
      className="sm:max-w-[960px]"
      description="Free forever for everyday work. Bring your own free keys for unlimited use, or unlock lifetime Pro access with a one-time payment."
      onClose={onClose}
      open={open}
      title="Upgrade to Pro"
    >
      <div className="grid gap-3 md:grid-cols-3 md:gap-3.5">
        <PlanCard
          badge="Free Plan"
          cta={
            <button
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 text-[12px] font-semibold text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400"
              disabled
              type="button"
            >
              <Check className="size-3.5" strokeWidth={2.4} />
              Current plan
            </button>
          }
          features={[
            "20 chats per day",
            "3 images per day",
            "2 videos per day",
            "3 voice generations per day",
            "OmniMind-1 Smart Auto",
            "Gemini, Groq & OpenRouter fallback",
            "Resets every 24 hours",
          ]}
          icon={Sparkles}
          name="Free"
          price="$0"
          priceNote="/mo"
          tagline="For everyday ideas"
        />

        <PlanCard
          badge={byokActive ? "BYOK · Active" : "BYOK Unlimited"}
          cta={
            <button
              className={cn(
                "flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-[12px] font-semibold transition",
                byokActive
                  ? "border-emerald-300/80 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200 dark:hover:bg-emerald-400/15"
                  : "border-indigo-200/80 bg-indigo-50 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-200 dark:hover:bg-indigo-400/15",
              )}
              onClick={onOpenSettings}
              type="button"
            >
              {byokActive ? (
                <BadgeCheck className="size-3.5" strokeWidth={2.2} />
              ) : (
                <KeyRound className="size-3.5" strokeWidth={2.2} />
              )}
              {byokActive ? "Manage keys" : "Add your keys"}
            </button>
          }
          features={[
            "Unlimited chats, images, videos & voices",
            "Use your free Gemini, Groq or HF keys",
            "Priority provider access",
            "All flagship routing features",
            "Ideal for students & power users",
            "No credit card, no expiry",
          ]}
          icon={InfinityIcon}
          name="BYOK Unlimited"
          price="$0"
          priceNote="/mo with your keys"
          tagline="Bring your own keys"
        />

        <PlanCard
          badge={pro.active ? "Pro · Active" : "Lifetime Access"}
          cta={
            pro.active ? (
              <div className="rounded-lg border border-emerald-300/50 bg-emerald-400/10 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-100">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Crown className="size-3.5" strokeWidth={2.2} />
                  PRO is active
                </span>
                <span className="mt-0.5 block opacity-80">
                  {pro.license?.source === "master"
                    ? "Demo key active on this device."
                    : pro.license?.email
                      ? `Activated for ${pro.license.email}`
                      : "Lifetime access unlocked on this device."}
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <a
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-[12px] font-bold text-zinc-950 shadow-[0_10px_24px_-14px_rgba(251,191,36,0.9)] transition hover:brightness-105"
                  href={PRO_CHECKOUT_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  <span aria-hidden="true">👑</span>
                  Unlock Pro Access ($9)
                </a>

                <form className="space-y-1.5" onSubmit={activateLicense}>
                  <p className="text-[10px] font-medium text-indigo-100/70">
                    Already have a key? Enter License Key
                  </p>
                  <label className="relative block">
                    <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-white/40" />
                    <input
                      aria-label="OmniMind Pro license key"
                      autoComplete="off"
                      className="h-9 w-full rounded-lg border border-white/15 bg-white/[0.07] pl-8 pr-2 text-[11.5px] text-white outline-none transition placeholder:text-white/35 focus:border-amber-300/60 focus:ring-2 focus:ring-amber-300/20 disabled:opacity-60"
                      disabled={verifying}
                      onChange={(event) => {
                        setLicenseKey(event.target.value);
                        setLicenseError(null);
                      }}
                      placeholder="Paste your Gumroad license key"
                      spellCheck={false}
                      type="text"
                      value={licenseKey}
                    />
                  </label>
                  <button
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.08] text-[12px] font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.14] disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={verifying || !licenseKey.trim()}
                    type="submit"
                  >
                    {verifying ? (
                      <Loader2
                        className="size-3.5 animate-spin"
                        strokeWidth={2.2}
                      />
                    ) : (
                      <BadgeCheck className="size-3.5" strokeWidth={2.2} />
                    )}
                    {verifying ? "Verifying..." : "Activate"}
                  </button>
                  {licenseError ? (
                    <p
                      className="text-[10px] font-medium leading-relaxed text-red-300"
                      role="alert"
                    >
                      {licenseError}
                    </p>
                  ) : (
                    <p className="text-[9.5px] leading-relaxed text-indigo-200/50">
                      Verified securely with Gumroad. Your key stays on this
                      device.
                    </p>
                  )}
                </form>
              </div>
            )
          }
          features={[
            "Unlimited chats, images, videos & voices",
            "No API key required",
            "Watermark-free HTML & share exports",
            "Priority provider and GPU queue",
            "No daily caps in AI Team or Boardroom",
            "Lifetime updates, one payment",
            "Email support",
          ]}
          highlight
          icon={Crown}
          name="OmniMind Pro"
          price="$9"
          priceNote="one-time"
          tagline="One-time Lifetime Access • Early Supporter Deal"
        />
      </div>

      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-zinc-500 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07] dark:bg-white/[0.025] dark:text-zinc-400">
        <span className="flex items-start gap-1.5">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.9} />
          Free limits reset every 24 hours. BYOK keys and Pro licenses stay in
          your browser.
        </span>
        <span className="flex items-center gap-1 font-medium text-zinc-400 dark:text-zinc-500">
          <ArrowUpRight className="size-3" strokeWidth={2} />
          One-time payment · Secure Gumroad checkout
        </span>
      </div>
    </Modal>
  );
}
