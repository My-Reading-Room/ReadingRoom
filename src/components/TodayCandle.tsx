/**
 * The goal candle: it burns down as today's minutes add up, so a full candle
 * means nothing read yet and a stub means the goal is nearly met. Once it is
 * met the flame goes out, smoke curls up and the night sky comes in behind: time
 * for sleep. The caption beside it says the same in words, so the drawing itself
 * is decorative. Motion is in today.css and plays once.
 */
export function TodayCandle({ minutes, target }: { minutes: number; target: number }) {
  const done = Math.min(1, Math.max(0, minutes / target));
  const met = done >= 1;
  // Wax runs from y=92 (full) down to y=190 (a stub); the flame sits on top.
  const top = Math.round(92 + done * 98);
  return (
    <svg viewBox="0 0 120 250" width="118" aria-hidden="true" className="today-scene">
      {met ? (
        <g className="candle-night">
          <path
            d="M60 4C96 2 118 34 117 84C118 140 104 214 60 214C18 214 2 142 3 86C2 36 24 4 60 4Z"
            fill="#1f4131"
            filter="url(#paint)"
          />
          <path d="M78 26C60 30 56 54 74 62C82 66 92 62 96 56C84 56 72 42 78 26Z" fill="#f8dd93" />
          <path
            d="M30 40v10M25 45h10M24 92v8M20 96h8M98 92v10M93 97h10M44 20v6M41 23h6"
            stroke="#f8dd93"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <path
          d="M42 214V92C54 88 66 90 78 92V214"
          fill="none"
          stroke="#6b5a3f"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
      )}
      <g filter="url(#paint)">
        <g className={met ? "candle-flame out" : "candle-flame"}>
          <path
            d={`M60 ${top - 70}C82 ${top - 46} 78 ${top - 22} 60 ${top - 16}C42 ${top - 22} 40 ${top - 46} 60 ${top - 70}Z`}
            fill="#e08a3a"
          />
          <path
            d={`M60 ${top - 46}C70 ${top - 34} 68 ${top - 22} 60 ${top - 18}C52 ${top - 22} 51 ${top - 34} 60 ${top - 46}Z`}
            fill="#f8dd93"
          />
        </g>
        <path d={`M41 ${top}C50 ${top - 7} 70 ${top - 5} 79 ${top - 1}V216H41Z`} fill="#f0e0b4" />
        <path d="M16 214H104C100 234 84 242 60 242C36 242 20 234 16 214Z" fill="#1f6b82" />
        <path d="M98 218C116 214 118 236 96 234" fill="none" stroke="#1f6b82" strokeWidth="6" />
      </g>
      {met && (
        <path
          className="candle-smoke"
          d={`M60 ${top - 22}C48 ${top - 42} 74 ${top - 56} 60 ${top - 78}S70 ${top - 108} 58 ${top - 124}`}
          fill="none"
          stroke="#ece3cb"
          strokeWidth="4"
          strokeLinecap="round"
          pathLength="1"
        />
      )}
      <path
        d={`M60 ${top - 18}V${top - 2}`}
        stroke={met ? "#ece3cb" : "#2b1a0e"}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
