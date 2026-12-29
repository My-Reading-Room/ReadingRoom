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
  const { fontSize, lines } = spineTitleFit(title, width, height);
  return (
    <Link
      href={`/books/${book.id}`}
      className={["spine", current && "is-current", lines === 2 && "two-line"]
        .filter(Boolean)
        .join(" ")}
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

/**
 * Font size for a vertical spine title: one line when it fits at 14px or more,
 * otherwise two lines side by side (as long as the spine is wide enough).
 * Fell is about 0.5em per character; 60px is kept for padding and the symbol.
 */
export function spineTitleFit(title: string, width: number, height: number) {
  const room = height - 60;
  const one = room / (title.length * 0.52);
  if (one >= 14) return { fontSize: Math.min(21, one), lines: 1 as const };
  const two = Math.min(room / (Math.ceil(title.length / 2) * 0.52 + 1), (width - 10) / 2.2);
  return two > one
    ? { fontSize: Math.max(12, Math.min(21, two)), lines: 2 as const }
    : { fontSize: Math.max(12, one), lines: 1 as const };
}
