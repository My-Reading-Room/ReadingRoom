"use client";

import { useSyncExternalStore } from "react";

// "Seen" lives in device storage, never on the server; re-read it whenever storage changes.
const onStorage = (change: () => void) => {
  window.addEventListener("storage", change);
  return () => window.removeEventListener("storage", change);
};

/** Remember on this device that these recaps were opened or dismissed. */
export function markReplaysSeen(keys: string[]) {
  try {
    keys.forEach((key) => localStorage.setItem(key, "seen"));
  } catch {
    // private mode: the note simply returns next time
  }
  // The storage event only fires in other tabs, so tell this one too.
  window.dispatchEvent(new StorageEvent("storage"));
}

/**
 * The recap keys (replaySeenKey) this device hasn't opened or dismissed yet.
 * Empty while server rendering and when storage is blocked, so nobody is nagged.
 */
export function useUnseenReplays(keys: string[]): string[] {
  const unseen = useSyncExternalStore(
    onStorage,
    () => {
      try {
        return keys.filter((key) => localStorage.getItem(key) !== "seen").join("\n");
      } catch {
        return "";
      }
    },
    () => "",
  );
  return unseen ? unseen.split("\n") : [];
}
