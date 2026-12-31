"use client";

import { useEffect } from "react";

import { markReplaysSeen } from "@/hooks/useReplaySeen";

/** Opening a recap settles its "ready" note on this device, however the reader got here. */
export function MarkReplaySeen({ replayKey }: { replayKey: string }) {
  useEffect(() => markReplaysSeen([replayKey]), [replayKey]);
  return null;
}
