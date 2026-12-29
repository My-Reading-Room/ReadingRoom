// Painted shelf ornaments from the design canvas. Decorative only (aria-hidden).

/** Sleeping cat lying on the shelf (decor "cozy"). */
export function ShelfCat({ width = 170 }: { width?: number }) {
  return (
    <svg viewBox="0 0 170 96" width={width} height={(width * 96) / 170} aria-hidden="true">
      <g filter="url(#paint)">
        <path
          d="M18 94C4 70 26 34 74 34C86 34 96 38 104 40L108 14 122 28C130 26 138 27 144 30L158 18 158 48C164 66 152 82 136 84C140 94 128 96 118 95Z"
          fill="#D98B3F"
        />
        <path d="M20 92C40 98 96 96 122 92C116 82 96 86 70 86C48 86 34 82 20 92Z" fill="#F3DDB0" />
      </g>
      <path
        d="M52 38C50 48 52 54 56 60M70 35C68 46 70 52 74 58M88 37C87 45 88 50 92 55"
        fill="none"
        stroke="#8A4A1E"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M114 52q6 6 12 0M136 52q6 6 11 0M129 62l4 3 4-3M133 65v4"
        fill="none"
        stroke="#2B1A0E"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Potted plant (decor "cozy" and "plant"). */
export function ShelfPlant({ width = 108 }: { width?: number }) {
  return (
    <svg viewBox="0 0 120 190" width={width} height={(width * 190) / 120} aria-hidden="true">
      <g filter="url(#paint)">
        <path d="M58 138C54 100 58 70 60 46" fill="none" stroke="#7BAF8D" strokeWidth="4" />
        <path
          d="M60 48C40 34 42 14 58 2C74 16 74 34 60 48ZM58 84C34 84 18 70 14 48C38 48 54 62 58 84ZM60 76C64 54 82 42 106 42C102 66 84 78 60 76ZM57 118C36 122 18 112 8 94C30 88 50 98 57 118ZM60 112C70 92 90 86 112 94C102 114 82 120 60 112Z"
          fill="#7BAF8D"
        />
        <path d="M24 136H96L86 188H34Z" fill="#C9673F" />
        <path d="M20 128H100V144H20Z" fill="#DB8256" />
      </g>
    </svg>
  );
}
