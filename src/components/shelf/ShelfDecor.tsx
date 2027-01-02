"use client";

// Shelf ornaments: three painted here, the rest drawn in public/shelf/ and listed
// in src/lib/shelf-decor.ts. Decorative only (aria-hidden). The painted ones follow the reader's time of day and season (useSurroundings); without
// one (the not-found page, the tropics) they are the plain originals.
import { Fir } from "@/components/SeasonTouches";
import { useSurroundings } from "@/components/Surroundings";
import type { TimeOfDayId } from "@/lib/reading-habits";
import { LIGHTS, shelfItem, WINDOW_SIZE, type ShelfSpot } from "@/lib/shelf-decor";
import type { YearSeason } from "@/lib/surroundings";

/**
 * Any shelf item, or the window, at its shelf size, or smaller to fit a box. Candles, lamp and
 * lantern are lit in the evening and at night.
 */
export function ShelfOrnament({
  id,
  maxWidth = Infinity,
  maxHeight = Infinity,
}: {
  id: ShelfSpot;
  maxWidth?: number;
  maxHeight?: number;
}) {
  const time = useSurroundings()?.time;
  const size = id === "window" ? WINDOW_SIZE : shelfItem(id);
  const scale = Math.min(1, maxWidth / size.width, maxHeight / size.height);
  const width = Math.round(size.width * scale);
  if (id === "cat") return <ShelfCat width={width} />;
  if (id === "plant") return <ShelfPlant width={width} />;
  if (id === "window") return <ShelfWindow width={width} />;
  const lit =
    (LIGHTS as readonly string[]).includes(id) && (time === "evening" || time === "night");
  return (
    // Same-origin SVG at a fixed small size; next/image would add nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/shelf/${id}${lit ? "lit" : ""}.svg`}
      alt=""
      width={width}
      height={Math.round(size.height * scale)}
      loading="lazy"
      decoding="async"
    />
  );
}

/** Cat lying on the shelf: awake at midday and in the afternoon, in a scarf in winter. */
export function ShelfCat({ width = 128 }: { width?: number }) {
  const now = useSurroundings();
  const awake = now?.time === "midday" || now?.time === "afternoon";
  return (
    <svg viewBox="0 0 170 96" width={width} height={(width * 96) / 170} aria-hidden="true">
      <g filter="url(#paint)">
        <path
          d="M18 94C4 70 26 34 74 34C86 34 96 38 104 40L108 14 122 28C130 26 138 27 144 30L158 18 158 48C164 66 152 82 136 84C140 94 128 96 118 95Z"
          fill="#D98B3F"
        />
        <path d="M20 92C40 98 96 96 122 92C116 82 96 86 70 86C48 86 34 82 20 92Z" fill="#F3DDB0" />
        {now?.season === "winter" && (
          <path
            d="M104 70C120 84 146 84 158 68L161 79C148 95 122 95 102 82ZM112 84L126 88L122 96H106Z"
            fill="#B5443A"
          />
        )}
      </g>
      <path
        d="M52 38C50 48 52 54 56 60M70 35C68 46 70 52 74 58M88 37C87 45 88 50 92 55"
        fill="none"
        stroke="#8A4A1E"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {awake && (
        <g fill="#2B1A0E">
          <circle cx="120" cy="53" r="3.6" />
          <circle cx="142" cy="53" r="3.6" />
        </g>
      )}
      <path
        d={`${awake ? "" : "M114 52q6 6 12 0M136 52q6 6 11 0"}M129 62l4 3 4-3M133 65v4`}
        fill="none"
        stroke="#2B1A0E"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

const LEAVES: Record<YearSeason, string> = {
  winter: "#4B7A5B",
  spring: "#8FC08F",
  summer: "#5F9A6C",
  fall: "#D08A3C",
};

/** Potted plant: in blossom in spring, gold in fall, a small fir in winter. */
export function ShelfPlant({ width = 78 }: { width?: number }) {
  const season = useSurroundings()?.season ?? null;
  const leaves = season ? LEAVES[season] : "#7BAF8D";
  return (
    <svg viewBox="0 0 120 190" width={width} height={(width * 190) / 120} aria-hidden="true">
      <g filter="url(#paint)">
        {season === "winter" ? (
          <g transform="translate(60 134) scale(1.9)">
            <Fir x={0} y={0} />
          </g>
        ) : (
          <>
            <path d="M58 138C54 100 58 70 60 46" fill="none" stroke={leaves} strokeWidth="4" />
            <path
              d="M60 48C40 34 42 14 58 2C74 16 74 34 60 48ZM58 84C34 84 18 70 14 48C38 48 54 62 58 84ZM60 76C64 54 82 42 106 42C102 66 84 78 60 76ZM57 118C36 122 18 112 8 94C30 88 50 98 57 118ZM60 112C70 92 90 86 112 94C102 114 82 120 60 112Z"
              fill={leaves}
            />
            {(season === "spring" || season === "summer") && (
              <g fill={season === "spring" ? "#EAB0B4" : "#F0C35A"}>
                <circle cx="58" cy="14" r="8" />
                <circle cx="22" cy="54" r="7" />
                <circle cx="98" cy="48" r="7" />
                <circle cx="18" cy="98" r="6" />
                <circle cx="104" cy="98" r="6" />
              </g>
            )}
          </>
        )}
        <path d="M24 136H96L86 188H34Z" fill="#C9673F" />
        <path d="M20 128H100V144H20Z" fill="#DB8256" />
      </g>
    </svg>
  );
}

const SKY: Record<TimeOfDayId, string> = {
  morning: "#F3CFA8",
  midday: "#A9CCD3",
  afternoon: "#8FBFCB",
  evening: "#DDA183",
  night: "#22304A",
};
// The land outside, and the tree's leaves (none in winter).
const LAND: Record<YearSeason, [string, string | null]> = {
  winter: ["#E3EDEE", null],
  spring: ["#8FC08F", "#EAB0B4"],
  summer: ["#4B7A5B", "#2F6045"],
  fall: ["#B98A45", "#C7652E"],
};

/** A window in the wall: the sky at this time of day over the land at this time of year. */
export function ShelfWindow({ width = 118 }: { width?: number }) {
  const now = useSurroundings();
  const time = now?.time ?? "midday";
  const season = now?.season ?? null;
  const [land, tree] = LAND[season ?? "summer"];
  return (
    <svg viewBox="0 0 120 150" width={width} height={(width * 150) / 120} aria-hidden="true">
      <path d="M4 4H116V140H4Z" fill="#7A4A26" filter="url(#paint)" />
      {/* Its own svg, so the view stops at the frame. */}
      <svg x="12" y="12" width="96" height="120" viewBox="0 0 96 120">
        <rect width="96" height="120" fill={SKY[time]} />
        {time === "night" ? (
          <>
            <path
              d="M70 14C56 18 54 36 68 42C76 45 84 41 86 36C76 36 66 26 70 14Z"
              fill="#F8DD93"
            />
            <path
              d="M18 18v8M14 22h8M36 42v6M33 45h6M14 56v6M11 59h6M46 12v6M43 15h6"
              stroke="#F8DD93"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </>
        ) : (
          <circle
            cx={time === "morning" ? 20 : time === "midday" ? 46 : 72}
            cy={{ morning: 66, midday: 22, afternoon: 34, evening: 80 }[time]}
            r="13"
            fill={time === "evening" ? "#D9663A" : "#F8DD93"}
          />
        )}
        <path d="M0 92C22 76 50 78 96 90V120H0Z" fill={land} />
        <path
          d="M30 104C32 90 31 82 30 66M31 84L20 70M31 78L42 62"
          fill="none"
          stroke="#5A3A22"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {tree && (
          <path
            d="M30 36C44 34 54 46 50 58C52 70 42 78 31 75C18 79 8 70 11 58C8 46 16 35 30 36Z"
            fill={tree}
            filter="url(#cut)"
          />
        )}
        {season === "winter" && (
          <g fill="#FFFDF7">
            {[
              [12, 20],
              [34, 10],
              [56, 34],
              [80, 52],
              [64, 66],
              [88, 20],
              [8, 48],
              [50, 54],
              [74, 80],
            ].map(([cx, cy]) => (
              <circle key={`${cx}`} cx={cx} cy={cy} r="2.6" />
            ))}
          </g>
        )}
        {(season === "fall" || season === "spring") && tree && (
          <path
            d="M60 74l6 3M54 92l6-3M14 98l6 2M70 98l6-2M40 100l5 3"
            stroke={tree}
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}
      </svg>
      <path d="M57 10H63V134H57ZM10 68H110V74H10Z" fill="#7A4A26" />
      <path d="M0 134H120V150H0Z" fill="#8F5A2F" filter="url(#paint)" />
    </svg>
  );
}
