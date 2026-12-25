import type { Season } from "@/lib/season";

// Festive touches for the restaurant's header. Decoration only: hidden from screen readers,
// never takes a tap, still for reduced motion. CSS in globals.css (.season-*).

const CONFETTI = ["#CA2851", "#1A8F82", "#FFB173", "#F2B632"];

// Drifts down behind the header's text, over the cover photo.
export function SeasonFall({ season }: { season: Season }) {
  const snow = season.id === "christmas";
  return (
    <div aria-hidden="true" className="season-fall">
      {Array.from({ length: 14 }, (_, i) => {
        const size = snow ? 8 + ((i * 5) % 9) : 5 + (i % 3);
        return (
          <span
            key={i}
            style={{
              left: `${3 + ((i * 61) % 93)}%`,
              animationDuration: `${8 + ((i * 3) % 6)}s`,
              animationDelay: `-${((i * 3.7) % 13).toFixed(1)}s`,
            }}
          >
            {snow ? (
              <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="#8FB3D6" strokeWidth={size > 11 ? 1.8 : 2.4} strokeLinecap="round">
                <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" />
                {/* Side branches only where there is room for them to read. */}
                {size > 11 && [0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M9 3.5l3 3 3-3" transform={`rotate(${a} 12 12)`} />)}
              </svg>
            ) : (
              <i style={{ width: size, height: size * 1.6, background: CONFETTI[i % 4] }} />
            )}
          </span>
        );
      })}
    </div>
  );
}

function Tree({ x, h, star }: { x: number; h: number; star?: boolean }) {
  const s = h / 60;
  return (
    <g transform={`translate(${x} ${70 - h}) scale(${s})`}>
      <rect x={-3.5} y={50} width={7} height={12} rx={1.5} fill="#8A5A3C" />
      <g strokeWidth={3} strokeLinejoin="round">
        <path d="M0 24L20 51H-20Z" fill="#0C5F57" stroke="#0C5F57" />
        <path d="M0 13L16 36H-16Z" fill="#11766B" stroke="#11766B" />
        <path d="M0 2L11 20H-11Z" fill="#1A8F82" stroke="#1A8F82" />
      </g>
      <circle className="season-light" cx={-7} cy={31} r={2.4} fill="#FFB173" />
      <circle className="season-light" cx={6} cy={27} r={2.2} fill="#FF6766" />
      <circle className="season-light" cx={9} cy={45} r={2.6} fill="#FFE3B3" />
      <circle className="season-light" cx={-10} cy={47} r={2.4} fill="#FF6766" />
      {star && <path d="M0-8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.7L0 4.7l-5.1 2.8 1.1-5.7-4.2-3.9 5.7-.7z" fill="#F2B632" />}
    </g>
  );
}

function Gift({ x, box, ribbon }: { x: number; box: string; ribbon: string }) {
  return (
    <g transform={`translate(${x} 71) scale(0.85)`}>
      <rect x={-8} y={-11} width={16} height={11} rx={1.5} fill={box} />
      <rect x={-9} y={-14} width={18} height={4.5} rx={1.2} fill={box} />
      <path d="M0-14V0M-9-9.5H9" stroke={ribbon} strokeWidth={2.4} />
      <path d="M0-14c-2-5-7-5-6.5-2 .3 1.8 4 2 6.5 2s6.2-.2 6.5-2c.5-3-4.5-3-6.5 2z" fill="none" stroke={ribbon} strokeWidth={1.8} strokeLinejoin="round" />
    </g>
  );
}

// Santa looking out from behind the logo. Render just before the logo, which then covers his other half.
export function SeasonPeek({ season }: { season: Season }) {
  if (season.id !== "christmas") return null;
  return (
    <span aria-hidden="true" className="season-peek pointer-events-none absolute left-[4.1rem] top-0.5">
      <svg viewBox="0 0 60 62" className="w-[3.1rem] rotate-[14deg]">
        <path d="M11 22c-6 21 3 37 19 37s25-16 19-37z" fill="#fff" stroke="#D9CFC2" strokeWidth={1} />
        <path d="M14 30c0-3 1-6 2-8h28c1 2 2 5 2 8 0 9-7 15-16 15s-16-6-16-15z" fill="#F6C9A4" />
        <circle cx={18.5} cy={35} r={3.2} fill="#F29C86" opacity={0.7} />
        <circle cx={41.5} cy={35} r={3.2} fill="#F29C86" opacity={0.7} />
        <path d="M12 21C13 9 22 2 33 3c10 1 17 7 19 17l-6 1z" fill="#CA2851" />
        <path d="M44 9c5 3 8 7 8 14" fill="none" stroke="#A81E43" strokeWidth={2} strokeLinecap="round" />
        <circle cx={52.5} cy={24} r={4.6} fill="#fff" stroke="#D9CFC2" strokeWidth={1} />
        <rect x={9} y={17} width={42} height={8.5} rx={4.25} fill="#fff" stroke="#D9CFC2" strokeWidth={1} />
        <g fill="#2A2825">
          <ellipse cx={23.5} cy={31} rx={2.1} ry={2.6} />
          <ellipse cx={36.5} cy={31} rx={2.1} ry={2.6} />
        </g>
        <path d="M14 38c3 3 9 3 16-1 7 4 13 4 16 1 1 11-6 18-16 18s-17-7-16-18z" fill="#fff" />
        <path d="M30 38c-3-2.5-9-2-11 2 4 2.5 9 1.5 11-1 2 2.5 7 3.5 11 1-2-4-8-4.5-11-2z" fill="#fff" stroke="#D9CFC2" strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M27 43.5c1.5 2 4.5 2 6 0" fill="none" stroke="#A81E43" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={30} cy={35.5} r={2.7} fill="#EE8A74" />
      </svg>
    </span>
  );
}

function Firework({ x, y, r, colour }: { x: number; y: number; r: number; colour: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="season-burst" stroke={colour} strokeWidth={2.4} strokeLinecap="round">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={`M0 ${-r * 0.4}V${-r}`} transform={`rotate(${i * 45})`} />
        ))}
      </g>
    </g>
  );
}

// Stands in the empty space beside the logo, on the same line as its foot.
export function SeasonScene({ season }: { season: Season }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 130 74" className="pointer-events-none absolute bottom-0 right-0 h-[4.25rem]">
      {season.id === "christmas" ? (
        <>
          <Tree x={24} h={40} />
          <Tree x={104} h={46} />
          <Tree x={64} h={58} star />
          <Gift x={44} box="#CA2851" ribbon="#FFE3B3" />
          <Gift x={85} box="#F2B632" ribbon="#CA2851" />
        </>
      ) : (
        <>
          <Firework x={26} y={24} r={15} colour="#1A8F82" />
          <Firework x={68} y={17} r={14} colour="#F2B632" />
          <Firework x={108} y={25} r={16} colour="#E8454F" />
          <text x={67} y={70} textAnchor="middle" fontSize={27} fontWeight={800} letterSpacing={-0.5} className="fill-brand-600">
            {season.newYear}
          </text>
        </>
      )}
    </svg>
  );
}
