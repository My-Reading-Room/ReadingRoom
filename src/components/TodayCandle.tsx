/**
 * The goal candle: it burns down as today's minutes add up, so a full candle
 * means nothing read yet and a stub means the goal is nearly met. The caption
 * beside it states the numbers, so the drawing itself is decorative.
 */
export function TodayCandle({ minutes, target }: { minutes: number; target: number }) {
  const done = Math.min(1, Math.max(0, minutes / target));
  // Wax runs from y=92 (full) down to y=200 (spent); the flame sits on top.
  const top = Math.round(92 + done * 108);
  return (
    <svg viewBox="0 0 120 250" width="118" aria-hidden="true" className="today-candle">
      <path
        d="M42 214V92C54 88 66 90 78 92V214"
        fill="none"
        stroke="#6b5a3f"
        strokeWidth="2"
        strokeDasharray="6 6"
      />
      <g filter="url(#paint)">
        <path
          d={`M60 ${top - 70}C82 ${top - 46} 78 ${top - 22} 60 ${top - 16}C42 ${top - 22} 40 ${top - 46} 60 ${top - 70}Z`}
          fill="#e08a3a"
        />
        <path
          d={`M60 ${top - 46}C70 ${top - 34} 68 ${top - 22} 60 ${top - 18}C52 ${top - 22} 51 ${top - 34} 60 ${top - 46}Z`}
          fill="#f8dd93"
        />
        <path d={`M41 ${top}C50 ${top - 7} 70 ${top - 5} 79 ${top - 1}V216H41Z`} fill="#f0e0b4" />
        <path d="M16 214H104C100 234 84 242 60 242C36 242 20 234 16 214Z" fill="#1f6b82" />
        <path d="M98 218C116 214 118 236 96 234" fill="none" stroke="#1f6b82" strokeWidth="6" />
      </g>
      <path
        d={`M60 ${top - 18}V${top - 2}`}
        stroke="#2b1a0e"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
