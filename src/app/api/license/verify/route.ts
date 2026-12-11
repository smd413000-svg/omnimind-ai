import { NextResponse } from "next/server";
import { MASTER_PRO_KEY } from "@/lib/pro-license";

export const maxDuration = 30;

const GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
const MAX_BODY_BYTES = 4_096;
const MIN_KEY_LENGTH = 4;
const MAX_KEY_LENGTH = 200;

type GumroadPurchase = {
  email?: unknown;
  product_name?: unknown;
  refunded?: unknown;
  chargebacked?: unknown;
  disputed?: unknown;
};

type GumroadResponse = {
  success?: unknown;
  purchase?: GumroadPurchase;
  message?: unknown;
};

function invalid(message: string, status = 200) {
  return NextResponse.json(
    { valid: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return invalid("That request is too large.", 413);
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return invalid("Send a JSON body with a license key.", 400);
  }

  const key = (payload as { key?: unknown } | null)?.key;

  if (typeof key !== "string") {
    return invalid("Send a JSON body with a license key.", 400);
  }

  const licenseKey = key.trim();

  if (licenseKey.length < MIN_KEY_LENGTH || licenseKey.length > MAX_KEY_LENGTH) {
    return invalid("Enter a valid license key.");
  }

  // The browser store accepts this key instantly for offline demos; keep the
  // server check too so direct API calls behave the same way.
  if (licenseKey.toUpperCase() === MASTER_PRO_KEY) {
    return NextResponse.json(
      { valid: true, source: "master" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const productId = process.env.GUMROAD_PRODUCT_ID?.trim();
  const productPermalink = process.env.GUMROAD_PRODUCT_PERMALINK?.trim();

  if (!productId && !productPermalink) {
    console.error(
      "[OmniMind] License verification is missing GUMROAD_PRODUCT_ID or GUMROAD_PRODUCT_PERMALINK.",
    );

    return NextResponse.json(
      {
        valid: false,
        error:
          "License verification is not configured yet. Add your Gumroad product ID or permalink to the environment.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const form = new URLSearchParams();

  form.set("license_key", licenseKey);
  form.set("increment_uses_count", "false");

  if (productId) form.set("product_id", productId);
  else if (productPermalink) form.set("product_permalink", productPermalink);

  try {
    const response = await fetch(GUMROAD_VERIFY_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => null)) as
      | GumroadResponse
      | null;

    if (!response.ok || data?.success !== true) {
      console.warn(
        "[OmniMind] Gumroad rejected a license key:",
        typeof data?.message === "string" ? data.message : response.status,
      );

      return invalid(
        "That license key was not recognized. Check the key from your Gumroad receipt and try again.",
      );
    }

    const purchase = data.purchase ?? {};

    if (
      purchase.refunded === true ||
      purchase.chargebacked === true ||
      purchase.disputed === true
    ) {
      return invalid(
        "That purchase was refunded or disputed, so Pro access cannot be activated.",
      );
    }

    return NextResponse.json(
      {
        valid: true,
        source: "gumroad",
        email:
          typeof purchase.email === "string" ? purchase.email : undefined,
        productName:
          typeof purchase.product_name === "string"
            ? purchase.product_name
            : undefined,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[OmniMind] Gumroad license verification failed:",
      error instanceof Error ? error.message : error,
    );

    return invalid(
      "Could not reach Gumroad to verify that key. Try again in a moment.",
      502,
    );
  }
}
