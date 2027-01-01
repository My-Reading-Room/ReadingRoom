import { ShelfCat, ShelfPlant, ShelfWindow } from "@/components/shelf/ShelfDecor";
import { Surroundings } from "@/components/Surroundings";
import { localSurroundings } from "@/utils/local-today";

// A few painted spines for the wall beside the form (decorative only).
const SPINES = [
  ["#a94e34", 58, 230],
  ["#9dbb8b", 44, 196],
  ["#6e2327", 50, 216],
  ["#eadfc2", 40, 188],
  ["#336d78", 64, 222],
] as const;

/**
 * Sign in, sign up and both password pages: the green wall with a little shelf
 * on one side, the form on the other (stacked on phones, wall on top).
 */
export default async function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <Surroundings className="surroundings" initial={await localSurroundings()}>
      <main className="auth-page">
        <div className="auth-wall paint-wall" aria-hidden="true">
          <div className="auth-window">
            <ShelfWindow width={170} />
          </div>
          <div className="auth-shelf">
            <ShelfPlant width={110} />
            {SPINES.map(([color, w, h]) => (
              <span
                key={color}
                className="auth-spine"
                style={{ background: color, width: w, height: h }}
              />
            ))}
            <ShelfCat width={160} />
          </div>
          <div className="auth-plank" />
        </div>
        <div className="auth-side">
          <div className="auth-card">
            <p className="auth-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="" width={84} height={58} />
              <span>
                reading <em>room.</em>
              </span>
            </p>
            {children}
          </div>
        </div>
      </main>
    </Surroundings>
  );
}
