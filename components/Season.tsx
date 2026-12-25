import { LOOKS } from "@/components/season-art";
import type { Season } from "@/lib/season";

// Festive touches (what each occasion looks like: season-art). Decoration only: hidden from screen
// readers, never takes a tap, still for reduced motion. CSS in globals.css (.season-*).

// Drifts down behind the text. Fills the nearest relative box.
export function SeasonFall({ season }: { season: Season }) {
  return (
    <div aria-hidden="true" className="season-fall">
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${3 + ((i * 61) % 93)}%`,
            animationDuration: `${8 + ((i * 3) % 6)}s`,
            animationDelay: `-${((i * 3.7) % 13).toFixed(1)}s`,
          }}
        >
          {LOOKS[season.id].fall(i)}
        </span>
      ))}
    </div>
  );
}

// Someone looking out from behind the logo or a card. Render just before it, so it covers their other half.
export function SeasonPeek({ season, className = "left-[4.1rem] top-0.5" }: { season: Season; className?: string }) {
  const { peek } = LOOKS[season.id];
  return peek ? (
    <span aria-hidden="true" className={`season-peek pointer-events-none absolute ${className}`}>
      <svg viewBox="0 0 60 62" className="w-[3.1rem] rotate-[14deg] overflow-visible">
        {peek}
      </svg>
    </span>
  ) : null;
}

// The little scene, standing on a soft patch of ground along its bottom edge.
export function SeasonScene({ season, className = "absolute bottom-0 right-0 h-[4.25rem]" }: { season: Season; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 130 74" className={`pointer-events-none ${className}`}>
      {season.id !== "newyear" && <ellipse cx={65} cy={70} rx={64} ry={3.6} className="fill-ink-200" />}
      {LOOKS[season.id].scene(season)}
    </svg>
  );
}
