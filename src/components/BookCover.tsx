"use client";

import { useEffect, useRef, useState } from "react";

import { allowedCoverUrl } from "@/lib/cover-hosts";
import { spineColors } from "@/lib/shelf-header";

type Props = {
  title: string;
  author?: string | null;
  coverUrl?: string | null;
  size?: "small" | "large";
};

type Status = "loading" | "loaded" | "painted";

/**
 * A book cover: the real image from an allowed host (the CSP blocks any other),
 * or a painted cover in the book's spine colour with its title and author.
 * While the image loads, only the paint shows, so the title never flashes
 * up underneath it; if it fails, the painted cover stays.
 */
export function BookCover({ title, author, coverUrl, size }: Props) {
  const src = allowedCoverUrl(coverUrl);
  const [status, setStatus] = useState<Status>(src ? "loading" : "painted");
  const img = useRef<HTMLImageElement>(null);
  // Same paint as the book's spine on the shelf, so it is recognisable in both.
  const { bg, ink } = spineColors(title);

  // An image that finished (or failed) before hydration never fires onLoad/onError.
  useEffect(() => {
    const el = img.current;
    if (!el?.complete) return;
    setStatus(el.naturalWidth > 0 ? "loaded" : "painted");
  }, []);

  return (
    <div
      className={size ? `cover ${size}` : "cover"}
      data-status={status}
      style={{ "--cover": bg, "--cover-ink": ink } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="cover-title">{title}</span>
      {author && <span className="cover-author">{author}</span>}
      {src && status !== "painted" && (
        // A plain <img>: covers come straight from the allowed hosts, which
        // avoids running every cover through the image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("painted")}
        />
      )}
    </div>
  );
}
