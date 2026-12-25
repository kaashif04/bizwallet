import type { ReactNode } from "react";
import type { Season, SeasonId } from "@/lib/season";

// The drawings for each occasion in lib/season: what drifts down, who peeks out, and the little scene.
// fall: one piece by its number. peek: 60 x 62, only the right half shows beside a logo. scene: 130 x 74, ground at y 70.

const pick = <T,>(list: T[], i: number) => list[i % list.length];
const svg = (size: number, children: ReactNode, props = {}) => (
  <svg viewBox="0 0 24 24" width={size} height={size} {...props}>
    {children}
  </svg>
);
const confetti = (colours: string[]) => (i: number) => {
  const w = 5 + (i % 3);
  return <i style={{ width: w, height: w * 1.6, background: pick(colours, i) }} />;
};
const SPARK = "M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z";
const PETAL = "M12 2c6 5 7 13 0 20C5 15 6 7 12 2z";
const spark = (i: number) => svg(7 + ((i * 5) % 7), <path d={SPARK} fill={pick(["#F2B632", "#FFD879"], i)} />);
const petal = (colours: string[]) => (i: number) => svg(8 + ((i * 5) % 6), <path d={PETAL} fill={pick(colours, i)} />);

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

// A string across the top of the scene, with things hanging from it.
function Garland({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <>
      <path d="M1 3Q65 21 129 3" fill="none" stroke={colour} strokeWidth={1.4} strokeLinecap="round" />
      {children}
    </>
  );
}

function Lantern({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="season-swing">
        <path d="M0-1V4M0 24V27" stroke="#D99A1E" strokeWidth={1.6} />
        <path d="M-1.6 27v7M0 27v8.5M1.6 27v7" stroke="#E8454F" strokeWidth={1.2} strokeLinecap="round" />
        <ellipse cy={14} rx={12.5} ry={9.6} fill="#D9303E" />
        <ellipse cy={14} rx={7.4} ry={9.6} fill="none" stroke="#F2716F" strokeWidth={1.1} />
        <path d="M0 4.4V23.6" stroke="#F2716F" strokeWidth={1.1} />
        <rect x={-5.5} y={2.8} width={11} height={3.2} rx={1.2} fill="#F2B632" />
        <rect x={-5.5} y={22} width={11} height={3.2} rx={1.2} fill="#F2B632" />
      </g>
    </g>
  );
}

// Mandarin orange tree in a red pot.
function Mandarin() {
  return (
    <g transform="translate(65 70)">
      <path d="M-9-13H9L6.5 0h-13z" fill="#CA2851" />
      <rect x={-10.5} y={-16} width={21} height={4.6} rx={1.6} fill="#E8454F" />
      <path d="M0-15v-8" stroke="#8A5A3C" strokeWidth={3} />
      <circle cy={-31} r={13.5} fill="#11766B" />
      <circle cx={-4} cy={-34} r={8.5} fill="#1A8F82" />
      {[[-7, -26], [5, -23], [9, -32], [0, -33], [-9, -36], [3, -41]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={3} fill="#F7931E" />
      ))}
    </g>
  );
}

function AngPow({ x, turn }: { x: number; turn: number }) {
  return (
    <g transform={`translate(${x} 70) rotate(${turn})`}>
      <rect x={-6} y={-18} width={12} height={18} rx={1.6} fill="#D9303E" />
      <path d="M-6-16.4c0 5 3 7 6 7s6-2 6-7c0-1-.7-1.6-1.6-1.6h-8.8c-.9 0-1.6.6-1.6 1.6z" fill="#B71F33" />
      <circle cy={-9} r={2.6} fill="#F2B632" />
    </g>
  );
}

// Mosque with lit windows. Colours read on the light and the dark page.
function Mosque() {
  return (
    <g>
      {[20, 110].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M-3.5 70V32h7V70z" fill="#1A8F82" />
          <rect x={-5.5} y={40} width={11} height={3} rx={1} fill="#0C5F57" />
          <path d="M-4.5 32c0-5 3-6 4.5-10 1.5 4 4.5 5 4.5 10z" fill="#F2B632" />
        </g>
      ))}
      <path d="M43 44c-6-15 14-19 22-30 8 11 28 15 22 30z" fill="#F2B632" />
      <path d="M52 44c-4-12 7-17 13-25" fill="none" stroke="#FFD879" strokeWidth={2} strokeLinecap="round" />
      <path d="M65 14V9" stroke="#F2B632" strokeWidth={1.6} />
      <path d="M67.8 7.6A3.6 3.6 0 1 1 65.4 1.5 3 3 0 0 0 67.8 7.6z" fill="#F2B632" />
      <rect x={30} y={44} width={70} height={26} rx={1.5} fill="#1A8F82" />
      <rect x={28} y={43} width={74} height={4} rx={1.5} fill="#0C5F57" />
      <path d="M57.5 70V60c0-5 5-6 7.5-9 2.5 3 7.5 4 7.5 9v10z" fill="#FFE3B3" />
      {[40, 90].map((x) => (
        <path key={x} className="season-light" d={`M${x - 4} 65v-7c0-3 3-4 4-6 1 2 4 3 4 6v7z`} fill="#FFE3B3" />
      ))}
    </g>
  );
}

function Ketupat({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="season-swing">
        <path d="M0-1V5" stroke="#7FA53A" strokeWidth={1.5} />
        <path d="M-1.5 27l-3 8M1.5 27l3 8" stroke="#7FA53A" strokeWidth={1.8} strokeLinecap="round" />
        <path d="M0 4L12 16 0 28-12 16z" fill="#8DBB3F" strokeLinejoin="round" />
        <path d="M0 4l4 4-12 12-4-4zM8 12l4 4L0 28l-4-4z" fill="#C5DE73" />
        <path d="M-4 8l12 12M0 4l12 12M-8 12L4 24M-12 16L0 28M4 8L-8 20M8 12L-4 24" stroke="#5E8A2A" strokeWidth={0.9} />
        <path d="M0 4L12 16 0 28-12 16z" fill="none" stroke="#5E8A2A" strokeWidth={1.3} strokeLinejoin="round" />
      </g>
    </g>
  );
}

const Flame = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <g className="season-flame">
      <path d="M0-13c4 5 5 7 5 9a5 5 0 0 1-10 0c0-2 1-4 5-9z" fill="#F7931E" />
      <path d="M0-7.5c2 2.6 2.6 3.8 2.6 5a2.6 2.6 0 0 1-5.2 0c0-1.2.6-2.4 2.6-5z" fill="#FFE27A" />
    </g>
  </g>
);

// Oil lamp on a stick (pelita), lit in the last nights before Raya.
const Pelita = ({ x, h }: { x: number; h: number }) => (
  <g transform={`translate(${x} 70)`}>
    <path d={`M0 0V${-h}`} stroke="#A9703F" strokeWidth={2.6} strokeLinecap="round" />
    <path d={`M-5.5 ${-h - 8}h11l-1.5 9h-8z`} fill="#1A8F82" />
    <rect x={-6.5} y={-h - 9.5} width={13} height={3} rx={1.2} fill="#F2B632" />
    <Flame x={0} y={-h - 9} s={0.75} />
  </g>
);

const Diya = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g transform={`translate(${x} 70) scale(${s})`}>
    <Flame x={0} y={-10} />
    <path d="M-15-11c3 3 27 3 30 0 0 7-6 11-15 11S-15-4-15-11z" fill="#B5472B" />
    <path d="M-15-11c3 3 27 3 30 0-1 4-29 4-30 0z" fill="#E8762F" />
    <path d="M-9-4.5h.01M-3-3h.01M3-3h.01M9-4.5h.01" stroke="#FFD879" strokeWidth={2.4} strokeLinecap="round" />
  </g>
);

function Marigold({ x, y, colour }: { x: number; y: number; colour: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle key={a} cy={-2.6} r={2.4} fill={colour} transform={`rotate(${a})`} />
      ))}
      <circle r={2} fill="#FFD879" />
    </g>
  );
}

const Sheep = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 70)`}>
    <path d="M-5-5v5M4-5v5" stroke="#6B5548" strokeWidth={2.2} strokeLinecap="round" />
    <path d="M-9-4a4.5 4.5 0 0 1-1-8.5A5 5 0 0 1-3-17a5 5 0 0 1 8 1 4.5 4.5 0 0 1 4 7A4.5 4.5 0 0 1 5-4z" fill="#fff" stroke="#D9CFC2" strokeWidth={1} />
    <path d="M-13-13c0-3 6-3 6 0 0 4-1 6-3 6s-3-2-3-6z" fill="#6B5548" />
    <circle cx={-10.8} cy={-11.5} r={0.8} fill="#fff" />
  </g>
);

// Jalur Gemilang: 14 stripes, blue corner over the top 8, crescent and 14-point star.
function Flag({ x, h }: { x: number; h: number }) {
  return (
    <g transform={`translate(${x} ${70 - h})`}>
      <path d={`M0 0V${h}`} stroke="#A8A29A" strokeWidth={2} strokeLinecap="round" />
      <circle cy={-1} r={2} fill="#F2B632" />
      <g className="season-wave">
        <g transform="translate(1 1.5) scale(1.45)">
          <rect width={28} height={14} fill="#fff" />
          {[0, 2, 4, 6, 8, 10, 12].map((y) => (
            <rect key={y} y={y} width={28} height={1} fill="#CC0001" />
          ))}
          <rect width={14} height={8} fill="#010066" />
          <path d="M8.3 6.4A3 3 0 1 1 8.3 1.6 2.6 2.6 0 1 0 8.3 6.4z" fill="#FFCC00" />
          <path
            d={`M${Array.from({ length: 28 }, (_, i) => {
              const r = i % 2 ? 1.1 : 2.1;
              const a = (i * Math.PI) / 14;
              return `${(9 + r * Math.sin(a)).toFixed(2)} ${(4 - r * Math.cos(a)).toFixed(2)}`;
            }).join("L")}z`}
            fill="#FFCC00"
          />
        </g>
      </g>
    </g>
  );
}

// Kuala Lumpur: Merdeka 118, the Twin Towers, KL Tower.
const Skyline = () => (
  <g fill="#1A8F82">
    <path d="M89 70V34l5-6 1.5-22L97 28l5 6v36z" fill="#11766B" />
    {[58, 76].map((x) => (
      <path key={x} d={`M${x - 6} 70V42l1.5-1v-6l1.5-1v-6l1.5-1v-5L${x} 14l1.5 8v5l1.5 1v6l1.5 1v6l1.5 1v28z`} />
    ))}
    <rect x={62} y={46} width={10} height={2.6} />
    <path d="M114.5 70l1.5-34h2l1.5 34zM111 36c0-5 12-5 12 0l-2 3h-8zM116.5 32l.5-15 .5 15z" fill="#4DB0A3" />
    <path d="M56 50h4M56 56h4M56 62h4M74 50h4M74 56h4M74 62h4M93 42h5M93 49h5M93 56h5" stroke="#FFE3B3" strokeWidth={1.4} strokeLinecap="round" />
  </g>
);

// Bunga raya, the national flower.
const Hibiscus = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M4 5c7-1 11 1 13 5-6 2-10 1-13-5z" fill="#1A8F82" />
    {[0, 72, 144, 216, 288].map((a) => (
      <path key={a} d="M0 0c-7-4-7-13 0-14 7 1 7 10 0 14z" fill="#E8303F" stroke="#B71F33" strokeWidth={0.6} transform={`rotate(${a})`} />
    ))}
    <path d="M0 0l7-9" stroke="#FFD879" strokeWidth={1.8} strokeLinecap="round" />
    <path d="M7-9h.01M8.5-7.5h.01M5.5-10.5h.01" stroke="#F2B632" strokeWidth={2.6} strokeLinecap="round" />
  </g>
);

const eyes = (x1: number, x2: number, y: number, r = 2.3) => (
  <g>
    {[x1, x2].map((x) => (
      <g key={x}>
        <ellipse cx={x} cy={y} rx={r} ry={r * 1.25} fill="#2A2825" />
        <circle cx={x + 0.8} cy={y - 1} r={0.8} fill="#fff" />
      </g>
    ))}
  </g>
);

const SANTA = (
      <>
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
      </>
);

const LION = (
  <>
    {/* ears, then the fur all round */}
    <path d="M12 20C4 17 2 9 5 4c6 1 11 5 12 11zM48 20c8-3 10-11 7-16-6 1-11 5-12 11z" fill="#F2B632" stroke="#fff" strokeWidth={2.4} strokeLinejoin="round" />
    <g fill="#fff" stroke="#E3C98F" strokeWidth={0.8}>
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return <circle key={i} cx={30 + 20.5 * Math.sin(a)} cy={34 - 21 * Math.cos(a)} r={5.4} />;
      })}
    </g>
    <ellipse cx={30} cy={34} rx={21} ry={21.5} fill="#D9303E" />
    <path d="M12 23c3-7 14-7 16 1-4-1-6 0-8 2-3-2-5-3-8-3zM48 23c-3-7-14-7-16 1 4-1 6 0 8 2 3-2 5-3 8-3z" fill="#F2B632" />
    <circle cx={30} cy={13} r={5.5} fill="#F2B632" stroke="#D99A1E" strokeWidth={1} />
    <circle cx={21} cy={30} r={5.8} fill="#fff" />
    <circle cx={39} cy={30} r={5.8} fill="#fff" />
    {eyes(22, 38, 30.5, 3)}
    <path d="M25 36.5c0-4.5 10-4.5 10 0 0 3.5-10 3.5-10 0z" fill="#F2B632" />
    <path d="M14 40c8 3.5 24 3.5 32 0 0 9-6 14-16 14s-16-5-16-14z" fill="#8E1526" />
    <path d="M18 41.3c7 1.7 17 1.7 24 0v3.200c-7 1.7-17 1.7-24 0z" fill="#fff" />
    <path d="M24 50c3-3.5 9-3.5 12 0-3 4-9 4-12 0z" fill="#FF8A8A" />
    <path d="M17 52c1 6 4 4 5 8 2-3 4-2 8 1 4-3 6-4 8-1 1-4 4-2 5-8-7 6-19 6-26 0z" fill="#fff" stroke="#E3C98F" strokeWidth={0.8} strokeLinejoin="round" />
  </>
);

const MOON = (
  <path d="M27 4a27 27 0 1 0 28 38A22 22 0 1 1 27 4z" fill="#F2B632" stroke="#D99A1E" strokeWidth={1} strokeLinejoin="round" transform="translate(56 0) scale(-1 1) rotate(-8 30 30)" />
);

// A cat in a songkok.
const CAT = (
  <>
    <path d="M10 25l1-13 11 6zM50 25l-1-13-11 6z" fill="#F0A04B" stroke="#D9822B" strokeWidth={1} strokeLinejoin="round" />
    <path d="M8 36c0-13 9-20 22-20s22 7 22 20-9 21-22 21S8 49 8 36z" fill="#F5AE5E" stroke="#D9822B" strokeWidth={1} />
    <path d="M18 47c0-6 6-8 12-8s12 2 12 8-6 9-12 9-12-3-12-9z" fill="#FFF3E0" />
    <path d="M47 32l5-1M47 37l5 1M13 32l-5-1M13 37l-5 1" stroke="#D9822B" strokeWidth={2} strokeLinecap="round" />
    <path d="M14 22L17 5c8-3 18-3 26 0l3 17c-9-4-23-4-32 0z" fill="#0C5F57" stroke="#08443E" strokeWidth={1} strokeLinejoin="round" />
    <path d="M14.5 19.5c9-4 22-4 31 0l.6 3c-9-4-23-4-32.2 0z" fill="#F2B632" />
    {eyes(21, 39, 34, 2.7)}
    <circle cx={16.5} cy={41} r={3} fill="#F29C86" opacity={0.7} />
    <circle cx={43.5} cy={41} r={3} fill="#F29C86" opacity={0.7} />
    <path d="M27.5 40.5h5L30 43.5z" fill="#D9626A" />
    <path d="M30 43.5c0 4-5 4-6 1.5M30 43.5c0 4 5 4 6 1.5" fill="none" stroke="#8A4B2A" strokeWidth={1.3} strokeLinecap="round" />
    <path d="M45 44l8-1M45 47l7 2" stroke="#B98A5A" strokeWidth={0.9} strokeLinecap="round" />
  </>
);

const SHEEP = (
  <>
    <path d="M13 21c-6-7 1-14 8-12 3-7 15-7 18 0 8-2 14 6 8 12 7 3 7 12 1 14l-36 1C5 34 6 24 13 21z" fill="#fff" stroke="#D9CFC2" strokeWidth={1} />
    <path d="M13 30c-7-2-11 1-10 5 4 3 8 2 11-1zM47 30c7-2 11 1 10 5-4 3-8 2-11-1z" fill="#C99A78" stroke="#A97B5B" strokeWidth={0.8} />
    <path d="M14 27c0-6 7-8 16-8s16 2 16 8c0 14-5 30-16 30S14 41 14 27z" fill="#E9C6A6" stroke="#C99A78" strokeWidth={1} />
    <path d="M17 22c2-6 9-3 13-5 4 2 11-1 13 5-3 4-8 1-13 3-5-2-10 1-13-3z" fill="#fff" stroke="#D9CFC2" strokeWidth={0.9} />
    {eyes(22, 38, 34, 2.6)}
    <circle cx={19.5} cy={41} r={2.8} fill="#F29C86" opacity={0.7} />
    <circle cx={40.5} cy={41} r={2.8} fill="#F29C86" opacity={0.7} />
    <path d="M27 46c1-2 5-2 6 0l-3 2.5z" fill="#A9705A" />
    <path d="M30 48.5c0 3-4 3-5 1M30 48.5c0 3 4 3 5 1" fill="none" stroke="#8A5A46" strokeWidth={1.3} strokeLinecap="round" />
  </>
);

const TIGER = (
  <>
    <circle cx={13} cy={14} r={7.5} fill="#F08A2C" />
    <circle cx={47} cy={14} r={7.5} fill="#F08A2C" />
    <circle cx={13} cy={14} r={3.8} fill="#FFE3C2" />
    <circle cx={47} cy={14} r={3.8} fill="#FFE3C2" />
    <path d="M7 33C7 17 17 9 30 9s23 8 23 24-10 24-23 24S7 49 7 33z" fill="#F59A3A" />
    <path d="M15 45c0-8 7-10 15-10s15 2 15 10-7 11.5-15 11.5S15 53 15 45z" fill="#FFF6E9" />
    <path d="M30 10v8M24 11l1.5 6M36 11l-1.5 6M8 30l7 1.5M8 37l6.5 0M52 30l-7 1.5M52 37l-6.5 0M10 44l5-1M50 44l-5-1" stroke="#3A2A20" strokeWidth={2.5} strokeLinecap="round" />
    {eyes(21, 39, 30, 2.8)}
    <path d="M26 39c0-3 8-3 8 0 0 2-3 4-4 4s-4-2-4-4z" fill="#D9626A" />
    <path d="M30 43c0 5-6 5-7.5 2M30 43c0 5 6 5 7.5 2" fill="none" stroke="#3A2A20" strokeWidth={1.5} strokeLinecap="round" />
  </>
);

const PEACOCK = (
  <>
    {[-58, -32, -6, 20, 46, 72].map((a) => (
      <g key={a} transform={`rotate(${a} 28 44)`}>
        <path d="M28 44C18 22 22 4 28 3s10 19 0 41z" fill="#1A8F82" stroke="#0C5F57" strokeWidth={0.8} />
        <ellipse cx={28} cy={11} rx={4} ry={5.5} fill="#F2B632" />
        <ellipse cx={28} cy={12} rx={2.3} ry={3.3} fill="#2F5FD0" />
      </g>
    ))}
    <path d="M23 40c0-7 4-11 9-11s9 4 9 9c0 5 4 7 4 12 0 6-6 9-12.5 9S18 56 18 50c0-4 5-5 5-10z" fill="#2F6FD6" />
    <path d="M29 29l-3-8M32 28.5V20M35 29l3-8" stroke="#1D4FA8" strokeWidth={1.3} strokeLinecap="round" />
    <circle cx={26} cy={20.5} r={1.8} fill="#F2B632" />
    <circle cx={32} cy={19} r={1.8} fill="#F2B632" />
    <circle cx={38} cy={20.5} r={1.8} fill="#F2B632" />
    <circle cx={35.5} cy={36} r={3.8} fill="#fff" />
    {eyes(36, 36, 36, 2.1)}
    <path d="M40 38l8 2.5-8 3z" fill="#F7931E" />
  </>
);

type Look = { fall: (i: number) => ReactNode; peek?: ReactNode; scene: (season: Season) => ReactNode };

export const LOOKS: Record<SeasonId, Look> = {
  christmas: {
    fall: (i) => {
      const size = 8 + ((i * 5) % 9);
      // Side branches only where there is room for them to read.
      return svg(
        size,
        <>
          <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" />
          {size > 11 && [0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M9 3.5l3 3 3-3" transform={`rotate(${a} 12 12)`} />)}
        </>,
        { fill: "none", stroke: "#8FB3D6", strokeWidth: size > 11 ? 1.8 : 2.4, strokeLinecap: "round" }
      );
    },
    peek: SANTA,
    scene: () => (
      <>
        <Tree x={24} h={40} />
        <Tree x={104} h={46} />
        <Tree x={64} h={58} star />
        <Gift x={44} box="#CA2851" ribbon="#FFE3B3" />
        <Gift x={85} box="#F2B632" ribbon="#CA2851" />
      </>
    ),
  },
  newyear: {
    fall: confetti(["#CA2851", "#1A8F82", "#FFB173", "#F2B632"]),
    scene: ({ newYear }) => (
      <>
        <Firework x={26} y={24} r={15} colour="#1A8F82" />
        <Firework x={68} y={17} r={14} colour="#F2B632" />
        <Firework x={108} y={25} r={16} colour="#E8454F" />
        {newYear > 0 && (
          <text x={67} y={70} textAnchor="middle" fontSize={27} fontWeight={800} letterSpacing={-0.5} className="fill-brand-600">
            {newYear}
          </text>
        )}
      </>
    ),
  },
  cny: {
    fall: petal(["#F48FA6", "#F9B8C6", "#E8637F"]),
    peek: LION,
    scene: () => (
      <>
        <Garland colour="#D99A1E">
          <Lantern x={24} y={8} />
          <Lantern x={106} y={8} />
        </Garland>
        <Mandarin />
        <AngPow x={42} turn={-10} />
        <AngPow x={88} turn={10} />
      </>
    ),
  },
  puasa: {
    fall: spark,
    peek: MOON,
    scene: () => <Mosque />,
  },
  raya: {
    fall: (i) => (i % 3 ? spark(i) : svg(11, <path d="M12 1l11 11-11 11L1 12zM6.5 6.5l11 11M17.5 6.5l-11 11" fill="#A5CC58" stroke="#5E8A2A" strokeWidth={1.6} />)),
    peek: CAT,
    scene: () => (
      <>
        <Garland colour="#7FA53A">
          <Ketupat x={27} y={8} s={0.95} />
          <Ketupat x={65} y={12} s={1.1} />
          <Ketupat x={103} y={8} s={0.95} />
        </Garland>
        <Pelita x={10} h={14} />
        <Pelita x={46} h={10} />
        <Pelita x={84} h={10} />
        <Pelita x={120} h={14} />
      </>
    ),
  },
  haji: {
    fall: spark,
    peek: SHEEP,
    scene: () => (
      <>
        <Mosque />
        <Sheep x={36} />
        <Sheep x={98} />
      </>
    ),
  },
  merdeka: {
    fall: confetti(["#CC0001", "#3B6BD6", "#FFCC00"]),
    peek: TIGER,
    scene: () => (
      <>
        <Skyline />
        <Flag x={6} h={62} />
        <Hibiscus x={26} y={60} s={0.75} />
        <Hibiscus x={44} y={63} s={0.55} />
      </>
    ),
  },
  deepavali: {
    fall: petal(["#F59B23", "#F2B632", "#E8562A"]),
    peek: PEACOCK,
    scene: () => (
      <>
        <Garland colour="#1A8F82">
          {[14, 31, 48, 65, 82, 99, 116].map((x, i) => {
            const y = 3 + 18 * (x / 130) * (1 - x / 130) * 2;
            return (
              <g key={x}>
                <path d={`M${x + 8.5} ${y + 1}c4 5 4 10 0 15-4-5-4-10 0-15z`} fill="#1A8F82" />
                <Marigold x={x} y={y + 1} colour={i % 2 ? "#F7931E" : "#E8562A"} />
              </g>
            );
          })}
        </Garland>
        <Diya x={24} s={0.85} />
        <Diya x={65} s={1.2} />
        <Diya x={106} s={0.85} />
      </>
    ),
  },
};
