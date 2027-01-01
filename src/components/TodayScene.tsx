import type { TimeOfDayId } from "@/lib/reading-habits";

import type { YearSeason } from "@/lib/surroundings";

import { SeasonAround } from "./SeasonTouches";
import { TodayCandle } from "./TodayCandle";

/**
 * The drawing beside today's headline, filled in by today's minutes: a mug to
 * drink up in the morning, a sun to raise at midday, a flower to grow in the
 * afternoon, a sunset in the evening, a candle to burn down at night. Each has
 * its own "goal met" ending (empty mug, full rays, full bloom, first star,
 * candle out under a night sky). The season is around it (snow, tulips, a
 * sunflower, falling leaves) and in the flower and the hills. The caption states the numbers and the
 * ending, so the drawings are decorative.
 */
export function TodayScene({ part, ...props }: Props & { part: TimeOfDayId }) {
  const Scene = SCENES[part];
  return (
    <svg viewBox="-38 0 196 250" aria-hidden="true" className="today-scene">
      {props.season && <SeasonAround season={props.season} time={part} />}
      <Scene {...props} />
    </svg>
  );
}

const SCENES = {
  morning: Mug,
  midday: Sun,
  afternoon: Flower,
  evening: Sunset,
  night: TodayCandle,
};

type Props = { minutes: number; target: number; season: YearSeason | null };
const share = ({ minutes, target }: Props) => Math.min(1, Math.max(0, minutes / target));

/** A mug seen in cutaway: the coffee goes down as minutes add up, and steams until it is gone. */
function Mug(props: Props) {
  const done = share(props);
  const met = done >= 1;
  // Coffee runs from y=128 (full) down to y=214 (gone).
  const top = Math.round(128 + done * 86);
  return (
    <svg viewBox="0 0 120 250" width="120" height="250">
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
    <svg viewBox="0 0 120 250" width="120" height="250">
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

// Petals (two shades) and centre: poinsettia, blossom, sunflower, chrysanthemum.
const BLOOM: Record<YearSeason, [string, string, string]> = {
  winter: ["#9c432b", "#c75f45", "#e3a857"],
  spring: ["#d98a94", "#eab0b4", "#e3a857"],
  summer: ["#e3a857", "#f0c35a", "#6b3d1f"],
  fall: ["#c7772e", "#d99343", "#9c432b"],
};

/** A flower in a pot: the stem climbs to its dashed mark, then the bud opens. */
function Flower(props: Props) {
  const [petal, light, middle] = BLOOM[props.season ?? "winter"];
  const done = share(props);
  const met = done >= 1;
  // The bud rises from just above the soil (y=174) to its mark (y=62).
  const y = Math.round(174 - done * 112);
  const leaf = (at: number, side: 1 | -1) =>
    y < at - 12 && (
      <path
        d={`M60 ${at}C${60 + side * 10} ${at - 16} ${60 + side * 28} ${at - 18} ${60 + side * 36} ${at - 14}C${60 + side * 30} ${at} ${60 + side * 16} ${at + 6} 60 ${at}Z`}
        fill="#7baf8d"
      />
    );
  return (
    <svg viewBox="0 0 120 250" width="120" height="250">
      {!met && (
        <circle
          cx="60"
          cy="62"
          r="26"
          fill="none"
          stroke="#6b5a3f"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
      )}
      <path
        d={`M60 192C${58 - done * 6} ${190 - (190 - y) / 3} ${62 + done * 6} ${190 - (190 - y) / 1.5} 60 ${y}`}
        fill="none"
        stroke="#4b7a5b"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <g filter="url(#paint)">
        {leaf(168, 1)}
        {leaf(140, -1)}
        {leaf(112, 1)}
        {met ? (
          <g className="scene-rays">
            {Array.from({ length: 8 }, (_, i) => (
              <ellipse
                key={i}
                cx="60"
                cy="38"
                rx="11"
                ry="18"
                fill={i % 2 ? light : petal}
                transform={`rotate(${i * 45} 60 62)`}
              />
            ))}
            <circle cx="60" cy="62" r="13" fill={middle} />
          </g>
        ) : (
          <>
            <path
              d={`M60 ${y - 20}C72 ${y - 8} 70 ${y + 4} 60 ${y + 6}C50 ${y + 4} 48 ${y - 8} 60 ${y - 20}Z`}
              fill={petal}
            />
            <path
              d={`M49 ${y - 4}C54 ${y + 2} 66 ${y + 2} 71 ${y - 4}C71 ${y + 6} 66 ${y + 9} 60 ${y + 9}C54 ${y + 9} 49 ${y + 6} 49 ${y - 4}Z`}
              fill="#4b7a5b"
            />
          </>
        )}
        <path d="M26 200H94L86 240C85 244 82 246 78 246H42C38 246 35 244 34 240Z" fill="#1f6b82" />
        <path d="M21 188H99V204H21Z" fill="#1f6b82" />
      </g>
    </svg>
  );
}

// The far hill and the near one.
const HILLS: Record<YearSeason, [string, string]> = {
  winter: ["#a9c4cc", "#e3edee"],
  spring: ["#7baf8d", "#4b7a5b"],
  summer: ["#4b7a5b", "#1f4131"],
  fall: ["#c7772e", "#7a4a26"],
};

/** A sun going down behind the hills; at the goal it is gone and the first star is out. */
function Sunset(props: Props) {
  const [far, near] = HILLS[props.season ?? "summer"];
  const done = share(props);
  const met = done >= 1;
  // From high in the sky (y=62) to behind the hills (y=206).
  const y = Math.round(62 + done * 144);
  return (
    <svg viewBox="0 0 120 250" width="120" height="250">
      {met && (
        <g className="candle-night">
          <path
            d="M8 54C10 24 34 10 62 10C92 10 110 28 112 58V214H8Z"
            fill="#51447a"
            filter="url(#paint)"
          />
          <path
            d="M10 214C18 184 42 175 60 175C80 175 102 184 110 214Z"
            fill="#e08a3a"
            filter="url(#paint)"
          />
          <path d="M82 44L85 54L95 57L85 60L82 70L79 60L69 57L79 54Z" fill="#f8dd93" />
        </g>
      )}
      {!met && <path d="M4 184H116" stroke="#6b5a3f" strokeWidth="2" strokeDasharray="6 6" />}
      <g filter="url(#paint)">
        {!met && (
          <>
            <circle cx="60" cy={y} r="31" fill="#e08a3a" />
            <circle cx="56" cy={y - 4} r="19" fill="#e3a857" />
          </>
        )}
        <path d="M2 206C20 184 40 180 62 194C80 180 102 182 118 198V242H2Z" fill={far} />
        <path d="M2 222C26 206 52 206 74 216C92 208 106 208 118 214V244H2Z" fill={near} />
      </g>
    </svg>
  );
}
