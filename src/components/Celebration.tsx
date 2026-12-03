"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Visible, short-lived celebration on successful saves and recap reveals.
 * Uses a portal so it cannot be clipped by a book card or scroll container. */
export function Celebration({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    setVisible(true);
    const timeout = window.setTimeout(() => setVisible(false), 4300);
    return () => { window.clearTimeout(timeout); media.removeEventListener?.("change", update); };
  }, [label]);
  if (!visible || typeof document === "undefined") return null;
  return createPortal(
    <div className="reading-celebration" role="status" aria-live="polite">
      <div className="reading-celebration-label">🎉 {label}</div>
      {!reducedMotion && <div className="reading-celebration-particles" aria-hidden="true">
        {Array.from({length: 48}, (_, i) => <i key={i} style={{
          left: `${(i * 41 + 9) % 100}%`,
          animationDelay: `${(i % 9) * 0.10}s`,
          animationDuration: `${2.35 + (i % 5) * 0.22}s`,
        }}/>) }
      </div>}
    </div>, document.body,
  );
}
