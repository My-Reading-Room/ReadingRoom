"use client";

import { useState } from "react";

import { coverColor } from "@/lib/book-display";
import { allowedCoverUrl } from "@/lib/cover-hosts";

type Props = {
  title: string;
  author?: string | null;
  coverUrl?: string | null;
  /** RLS-authorized book id for proxying custom HTTPS and failed catalog covers. */
  bookId?: string | null;
  size?: "small" | "large";
};

/**
 * A typographic placeholder cover, with approved catalog images loaded directly
 * and owner-authorized custom HTTPS images fetched through a private proxy.
 * If the source fails to load, the placeholder stays visible.
 */
export function BookCover({ title, author, coverUrl, bookId, size }: Props) {
  return (
    <div
      className={size ? `cover ${size}` : "cover"}
      style={{ "--cover": coverColor(title), "--cover-ink": "#f6eacd" } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="cover-title">{title}</span>
      <span className="cover-mark">✦</span>
      <span className="cover-author">{author}</span>
      <CoverImage coverUrl={coverUrl} bookId={bookId} />
    </div>
  );
}

/** A catalog request may fail after a redirect; retry via our RLS-checked proxy. */
export function CoverImage({ coverUrl, bookId }: { coverUrl: string | null | undefined; bookId?: string | null }) {
  const direct = allowedCoverUrl(coverUrl);
  const proxy = bookId && /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(bookId) &&
    coverUrl && /^https:\/\//i.test(coverUrl) ? `/api/covers/${encodeURIComponent(bookId)}` : null;
  const src = direct || proxy;
  return src ? <CatalogImage key={`${src}:${proxy ?? ""}:${coverUrl ?? ""}`} src={src} fallback={direct ? proxy : null} /> : null;
}

function CatalogImage({ src, fallback }: { src: string; fallback: string | null }) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- catalog hosts or RLS-protected same-origin cover
    <img src={current} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
      onError={() => current !== fallback && fallback ? setCurrent(fallback) : setFailed(true)} />
  );
}
