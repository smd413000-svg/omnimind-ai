/**
 * Shared Pro license constants and types.
 *
 * Kept free of React imports so both the browser store and the server-side
 * Gumroad verification route can use the same definitions.
 */

export type ProLicenseSource = "master" | "gumroad";

export type ProLicense = {
  key: string;
  activatedAt: number;
  source: ProLicenseSource;
  email?: string;
  productName?: string;
};

export type ProSnapshot = {
  active: boolean;
  license: ProLicense | null;
};

export const PRO_STORAGE_KEY = "omnimind_pro_license_v1";

/** Built-in demo key for instant, offline testing of the Pro experience. */
export const MASTER_PRO_KEY = "OMNIMIND-PRO-2026";
