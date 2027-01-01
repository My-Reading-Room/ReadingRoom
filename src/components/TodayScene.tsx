import type { DayPart } from "@/lib/today";

import { TodayCandle } from "./TodayCandle";

/**
 * The drawing beside today's headline, filled in by today's minutes: a mug to
 * drink up in the morning, a sun to raise in the afternoon, a candle to burn
 * down at night. Each has its own "goal met" ending (empty mug, sun in full
 * rays, candle out under a night sky). The caption states the numbers and the
 * ending, so the drawings are decorative.
 */
export function TodayScene(props: { part: DayPart; minutes: number; target: number }) {
  if (props.part === "morning") return <Mug {...props} />;
  if (props.part === "afternoon") return <Sun {...props} />;
  return <TodayCandle {...props} />;
}

type Props = { minutes: number; target: number };
const share = ({ minutes, target }: Props) => Math.min(1, Math.max(0, minutes / target));

/** A mug seen in cutaway: the coffee goes down as minutes add up, and steams until it is gone. */
function Mug(props: Props) {
  const done = share(props);
  const met = done >= 1;
  // Coffee runs from y=128 (full) down to y=214 (gone).
  const top = Math.round(128 + done * 86);
  return (
    <svg viewBox="0 0 120 250" width="118" aria-hidden="true" className="today-scene">
      <g filter="url(#paint)">
        <path d="M8 228H104C100 238 84 243 56 243C28 243 12 238 8 228Z" fill="#9c432b" />
        <path
          d="M90 138C118 134 118 190 86 190"
          fill="none"
          stroke="#1f6b82"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path d="M14 112H94L90 214C89 224 82 228 72 228H36C26 228 19 224 18 214Z" fill="#1f6b82" />
        <path d="M22 120H86L83 212C82 218 78 220 72 220H36C30 220 26 218 25 212Z" fill="#fcf7eb" />
        {met ? (
          <path d="M34 216C46 212 62 213 74 216C66 220 42 220 34 216Z" fill="#8a5a34" />
        ) : (
          <path
            d={`M${23 + Math.round(done * 2)} ${top}C40 ${top - 5} 66 ${top + 4} ${85 - Math.round(done * 2)} ${top}L83 212C82 218 78 220 72 220H36C30 220 26 218 25 212Z`}
            fill="#6b3d1f"
          />
        )}
      </g>
      {!met && (
        <g fill="none" stroke="#8b7a5c" strokeWidth="4" strokeLinecap="round">
          <path className="scene-steam" d="M34 98C24 84 44 74 34 58S42 36 36 24" />
          <path className="scene-steam" d="M56 92C46 76 66 64 56 46S64 22 58 10" />
          <path className="scene-steam" d="M78 98C68 84 88 74 78 58S86 36 80 24" />
        </g>
      )}
    </svg>
  );
}

/** A sun that climbs out of an open book; at the goal it is fully up, in full rays. */
function Sun(props: Props) {
  const done = share(props);
  const met = done >= 1;
  // From half hidden behind the book (y=196) up to its dashed mark (y=78).
  const y = Math.round(196 - done * 118);
  return (
    <svg viewBox="0 0 120 250" width="118" aria-hidden="true" className="today-scene">
      {met ? (
        <g className="scene-rays" stroke="#e08a3a" strokeWidth="5" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={`M60 ${i % 2 ? 32 : 38}V${i % 2 ? 20 : 30}`}
              transform={`rotate(${i * 30} 60 78)`}
            />
          ))}
        </g>
      ) : (
        <circle
          cx="60"
          cy="78"
          r="31"
          fill="none"
          stroke="#6b5a3f"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
      )}
      <g filter="url(#paint)">
        <circle cx="60" cy={y} r="31" fill="#e3a857" />
        <circle cx="56" cy={y - 4} r="19" fill="#f8dd93" />
        <path
          d="M60 206C46 192 22 190 4 196V238C22 232 46 234 60 246C74 234 98 232 116 238V196C98 190 74 192 60 206Z"
          fill="#1f6b82"
        />
        <path
          d="M60 204C48 192 28 189 10 192V229C28 226 48 229 60 239C72 229 92 226 110 229V192C92 189 72 192 60 204Z"
          fill="#fcf7eb"
        />
      </g>
      <path
        d="M60 205V237M20 203C32 202 42 204 50 209M20 213C32 212 42 214 50 219M100 203C88 202 78 204 70 209M100 213C88 212 78 214 70 219"
        fill="none"
        stroke="#8b7a5c"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
