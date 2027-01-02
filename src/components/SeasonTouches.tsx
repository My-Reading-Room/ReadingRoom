import type { TimeOfDayId } from "@/lib/reading-habits";
import type { YearSeason } from "@/lib/surroundings";

// Small seasonal details, drawn around Today's scene and on the shelf. Decorative.

const PINK = "#d98a94";
const GOLD = "#e3a857";
const CLAY = "#9c432b";

const Flake = ({ x, y, r = 7 }: { x: number; y: number; r?: number }) => (
  <path
    d={`M${x} ${y - r}V${y + r}M${x - r * 0.87} ${y - r / 2}L${x + r * 0.87} ${y + r / 2}M${x - r * 0.87} ${y + r / 2}L${x + r * 0.87} ${y - r / 2}`}
    stroke="#6f9fb0"
    strokeWidth="2.4"
    strokeLinecap="round"
  />
);
const Leaf = ({ x, y, turn, fill }: { x: number; y: number; turn: number; fill: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M0 -11C8 -6 8 4 0 10C-8 4 -8 -6 0 -11Z" fill={fill} />
    <path d="M0 -6V15" stroke="#6b3d1f" strokeWidth="1.8" strokeLinecap="round" />
  </g>
);
const Grass = ({ x }: { x: number }) => (
  <path
    d={`M${x} 246C${x - 1} 238 ${x - 5} 232 ${x - 9} 229M${x + 4} 246C${x + 4} 236 ${x + 4} 230 ${x + 5} 224M${x + 8} 246C${x + 9} 238 ${x + 13} 233 ${x + 17} 231`}
    fill="none"
    stroke="#4b7a5b"
    strokeWidth="3.4"
    strokeLinecap="round"
  />
);
const Tulip = ({ x, y, fill }: { x: number; y: number; fill: string }) => (
  <>
    <path
      d={`M${x} 246V${y}M${x} 240C${x + 9} 236 ${x + 12} 226 ${x + 12} 218`}
      fill="none"
      stroke="#4b7a5b"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
    <path
      d={`M${x - 10} ${y - 20}L${x - 4} ${y - 13}L${x} ${y - 22}L${x + 4} ${y - 13}L${x + 10} ${y - 20}C${x + 12} ${y - 4} ${x + 7} ${y + 3} ${x} ${y + 3}C${x - 7} ${y + 3} ${x - 12} ${y - 4} ${x - 10} ${y - 20}Z`}
      fill={fill}
    />
  </>
);

/** A little fir tree with snow on it, standing on y. */
export const Fir = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-3 0V-10H3V0Z" fill="#6b3d1f" />
    <path
      d="M0 -66L13 -44H7L18 -26H10L22 -8H-22L-10 -26H-18L-7 -44H-13Z"
      fill="#4b7a5b"
      strokeLinejoin="round"
    />
    <path d="M0 -66L8 -52L2 -55L-4 -51L-8 -52ZM-18 -26L-8 -32L2 -28L-10 -25Z" fill="#fffdf7" />
  </g>
);

/** The season around Today's scene, in a box 38 wider than it on each side. */
export function SeasonAround({ season, time }: { season: YearSeason; time: TimeOfDayId }) {
  if (season === "winter")
    return (
      <g>
        <Flake x={-20} y={34} />
        <Flake x={140} y={58} r={8} />
        <Flake x={-26} y={104} r={5.5} />
        <Flake x={146} y={126} r={5.5} />
        <Flake x={-10} y={142} />
        <Flake x={134} y={176} r={6} />
        <g filter="url(#paint)">
          <Fir x={-14} y={240} />
          <path
            d="M-38 240C-26 228 -6 228 14 238C34 244 84 244 104 238C124 226 144 226 158 238V250H-38Z"
            fill="#cfe0e4"
          />
        </g>
      </g>
    );
  if (season === "spring")
    return (
      <g>
        <g fill={PINK} filter="url(#cut)">
          {[
            [-22, 52, 20],
            [142, 30, 70],
            [-10, 118, 110],
            [148, 112, 30],
            [-28, 156, 60],
          ].map(([x, y, turn]) => (
            <ellipse
              key={`${x}${y}`}
              cx={x}
              cy={y}
              rx="6.5"
              ry="4"
              transform={`rotate(${turn} ${x} ${y})`}
            />
          ))}
        </g>
        <Grass x={-34} />
        <Grass x={140} />
        <g filter="url(#paint)">
          <Tulip x={-14} y={204} fill={PINK} />
          <Tulip x={132} y={196} fill={GOLD} />
        </g>
      </g>
    );
  if (season === "summer")
    return (
      <g>
        <Grass x={-34} />
        <Grass x={-8} />
        <Grass x={122} />
        <Grass x={142} />
        {time === "evening" || time === "night" ? (
          <g fill="#f0c35a">
            {[
              [-22, 70],
              [138, 44],
              [-12, 136],
              [146, 110],
              [-28, 190],
              [134, 176],
            ].map(([x, y]) => (
              <g key={`${x}${y}`}>
                <circle cx={x} cy={y} r="9" opacity="0.35" />
                <circle cx={x} cy={y} r="3.6" fill="#c7772e" />
              </g>
            ))}
          </g>
        ) : (
          <>
            <path
              d="M126 150C150 148 154 122 138 120C124 120 128 140 142 132C150 126 148 110 142 100"
              fill="none"
              stroke="#6b5a3f"
              strokeWidth="2"
              strokeDasharray="2 6"
              strokeLinecap="round"
            />
            <g filter="url(#cut)">
              <ellipse
                cx="134"
                cy="80"
                rx="6"
                ry="9"
                fill="#a9ccd3"
                transform="rotate(-24 134 80)"
              />
              <ellipse
                cx="145"
                cy="80"
                rx="6"
                ry="9"
                fill="#a9ccd3"
                transform="rotate(20 145 80)"
              />
              <ellipse cx="140" cy="92" rx="12" ry="8.500" fill={GOLD} />
              <path d="M136 84V100M143 84V100" stroke="#2b1a0e" strokeWidth="3.4" />
            </g>
          </>
        )}
        <g filter="url(#paint)">
          <path d="M-18 246V176" stroke="#4b7a5b" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M-18 220C-34 220 -36 208 -36 204C-24 204 -18 210 -18 220Z" fill="#7baf8d" />
          {Array.from({ length: 9 }, (_, i) => (
            <ellipse
              key={i}
              cx="-18"
              cy="154"
              rx="5.5"
              ry="9"
              fill={GOLD}
              transform={`rotate(${i * 40} -18 166)`}
            />
          ))}
          <circle cx="-18" cy="166" r="8" fill="#6b3d1f" />
        </g>
      </g>
    );
  return (
    <g filter="url(#cut)">
      <Leaf x={-20} y={44} turn={30} fill="#c7772e" />
      <Leaf x={142} y={66} turn={-40} fill={CLAY} />
      <Leaf x={-12} y={120} turn={-25} fill={GOLD} />
      <Leaf x={146} y={142} turn={55} fill="#c7772e" />
      <Leaf x={-26} y={180} turn={70} fill={CLAY} />
      <Leaf x={-30} y={238} turn={82} fill={GOLD} />
      <Leaf x={-12} y={240} turn={-76} fill="#c7772e" />
      <path d="M138 212C137 206 139 202 143 200" stroke="#4b7a5b" strokeWidth="5" fill="none" />
      <path
        d="M138 212C150 206 158 216 157 228C156 242 148 247 138 246C126 247 118 242 117 228C116 216 126 206 138 212Z"
        fill="#d0762f"
      />
      <path
        d="M138 213C133 222 133 236 138 245M128 212C122 222 122 236 128 244M148 212C154 222 154 236 148 244"
        fill="none"
        stroke="#9c4f1e"
        strokeWidth="2"
      />
    </g>
  );
}
