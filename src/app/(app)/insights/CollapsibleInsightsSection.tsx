"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Native <details> keeps controls mounted when closed, preserving filters and
 * chart state. A hash link opens its section before scrolling to the heading. */
export function CollapsibleInsightsSection({
  id,
  title,
  eyebrow,
  description,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  eyebrow: string;
  description: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(defaultOpen);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === `#${id}` && ref.current) {
        setIsOpen(true);
        ref.current.open = true;
        ref.current.scrollIntoView({ block: "start" });
      }
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [id]);
  return (
    <details
      ref={ref}
      id={id}
      className="insights-collapsible"
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="insights-collapse-heading">
        <span className="insights-collapse-titles">
          <span className="eyebrow">{eyebrow}</span>
          <strong className="section-title">{title}</strong>
          <span className="section-sub">{description}</span>
        </span>
        <span className="insights-collapse-indicator" aria-hidden="true">⌄</span>
      </summary>
      <div className="insights-collapse-body">{children}</div>
    </details>
  );
}
