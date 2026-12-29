"use client";

import { useState } from "react";

import { allowedCoverUrl } from "@/lib/cover-hosts";
import { spineColors } from "@/lib/shelf-header";

type Props = {
  title: string;
  author?: string | null;
  coverUrl?: string | null;
  size?: "small" | "large";
};

/**
 * A typographic placeholder cover, with the real image layered on top when it
 * comes from an allowed host (the CSP would block any other). If the image
 * fails to load, the placeholder stays visible.
 */
export function BookCover({ title, author, coverUrl, size }: Props) {
  const [failed, setFailed] = useState(false);
  const src = allowedCoverUrl(coverUrl);
  // Same paint as the book's spine on the shelf, so it is recognisable in both.
  const { bg, ink } = spineColors(title);
  return (
    <div
      className={size ? `cover ${size}` : "cover"}
      style={{ "--cover": bg, "--cover-ink": ink } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="cover-title">{title}</span>
      <span className="cover-mark">✦</span>
      <span className="cover-author">{author}</span>
      {src && !failed && (
        // A plain <img>: covers come straight from the allowed hosts, which
        // avoids running every cover through the image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
