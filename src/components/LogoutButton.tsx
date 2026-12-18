"use client";

import { useSignOut } from "@/hooks/useSignOut";

export function LogoutButton() {
  const { signOut, pending, confirmLoss, cancel } = useSignOut();

  if (confirmLoss)
    return (
      <span className="notice warn" role="alert">
        Reading logs saved offline on this device haven&apos;t synced yet. Logging out deletes them.{" "}
        <button type="button" className="btn sm danger" onClick={signOut} disabled={pending}>
          Log out anyway
        </button>{" "}
        <button type="button" className="btn sm" onClick={cancel}>
          Stay signed in
        </button>
      </span>
    );
  return (
    <button type="button" className="btn sm" onClick={signOut} disabled={pending}>
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}
