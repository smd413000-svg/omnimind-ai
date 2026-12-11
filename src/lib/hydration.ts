"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

/**
 * Returns `false` during SSR and the hydration render, then `true` once React
 * has mounted on the client. This is the effect-free equivalent of a
 * `mounted` state flag, so browser-only data never leaks into the first paint.
 */
export function useHydrated() {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}
