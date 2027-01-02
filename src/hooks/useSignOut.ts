"use client";

import { useCallback, useState, useTransition } from "react";

import { signOut } from "@/app/(app)/actions";
import { signOutEverywhere } from "@/app/(app)/settings/actions";
import { deviceHasPendingLogs } from "@/lib/offline-reading-log";

/**
 * Signs out, wipes anything this app stored on the device, then does a full
 * page load of /login. The hard navigation matters: Next.js keeps recently
 * visited routes mounted in the background, so a client-side redirect could
 * leave the previous user's pages in memory.
 *
 * Clearing the device also deletes reading logs queued offline, so when any
 * are waiting the first call only sets `confirmLoss`; call it again to proceed.
 *
 * `everywhere` signs out every device (revokes all sessions, #18), not just this one.
 */
export function useSignOut({ everywhere = false }: { everywhere?: boolean } = {}) {
  const [pending, startTransition] = useTransition();
  const [confirmLoss, setConfirmLoss] = useState(false);

  const run = useCallback(() => {
    if (!confirmLoss) {
      let waiting = false;
      try {
        waiting = deviceHasPendingLogs(window.localStorage);
      } catch {
        // Storage can be unavailable; then there is nothing queued to lose.
      }
      if (waiting) {
        setConfirmLoss(true);
        return;
      }
    }
    startTransition(async () => {
      try {
        await (everywhere ? signOutEverywhere() : signOut());
      } finally {
        await clearDeviceData();
        window.location.replace("/login");
      }
    });
  }, [confirmLoss, everywhere]);

  return { signOut: run, pending, confirmLoss, cancel: () => setConfirmLoss(false) };
}

/** Wipe everything this app stored on the device: storage, caches and the service worker. */
export async function clearDeviceData() {
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // Storage can be unavailable (private mode, blocked site data).
  }

  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }

  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((r) => r.unregister()));
  }
}
