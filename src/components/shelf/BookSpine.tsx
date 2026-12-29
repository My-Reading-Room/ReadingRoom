import Link from "next/link";

import {
  headerSpineSize,
  SPINE_MOTIFS,
  spineColors,
  spineLabel,
  spineMotif,
  spineTitle,
  STACK_NOTE,
  stackRowWidth,
  type HeaderBook,
} from "@/lib/shelf-header";

type Props = {
  book: HeaderBook;
  /** Lying flat in the phone stack instead of standing on the laptop shelf. */
  lying?: boolean;
  /** Lift it on the shelf: the book page currently open. */
  current?: boolean;
  onPick?: () => void;
};

/**
 * One painted spine linking to /books/[id], upright on the laptop shelf or
 * lying flat in the phone stack. Colour and symbol come from the title and
 * first genre, so no artwork is needed.
 */
export function BookSpine({ book, lying = false, current = false, onPick }: Props) {
  const { bg, ink } = spineColors(book.title);
  const title = spineTitle(book.title);
  const motif = (
    <svg className="spine-motif" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={SPINE_MOTIFS[spineMotif(book.genres)]} />
    </svg>
  );

  if (lying) {
    return (
      <Link
        href={`/books/${book.id}`}
        className="stack-row"
        aria-label={spineLabel(book)}
        aria-current={current ? "page" : undefined}
        onClick={onPick}
        style={
          { "--paint": bg, color: ink, width: `${stackRowWidth(book)}%` } as React.CSSProperties
        }
      >
        <span className="stack-row-title">{title}</span>
        <span className="stack-row-note">
          {STACK_NOTE[book.status] ?? book.status}
          {motif}
        </span>
      </Link>
    );
  }

  const { width, height } = headerSpineSize(book);
  // Shrink long titles to fit the spine; spineTitle() already dropped series names.
  const fontSize = Math.max(14, Math.min(25, (height - 64) / (title.length * 0.47)));
  return (
    <Link
      href={`/books/${book.id}`}
      className={current ? "spine is-current" : "spine"}
      aria-label={spineLabel(book)}
      aria-current={current ? "page" : undefined}
      style={
        {
          "--paint": bg,
          color: ink,
          width,
          height,
          fontSize: `${fontSize}px`,
        } as React.CSSProperties
      }
    >
      <span className="spine-title">{title}</span>
      {motif}
    </Link>
  );
}
