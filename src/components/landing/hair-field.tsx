// Fiapos de cabelo espalhados pela página inteira — caem uma vez ao carregar e
// depois balançam devagar, até serem varridos no rodapé (ver hair-sweep.tsx).
// Server Component: posições vêm de um gerador com seed fixa (não Math.random),
// então o HTML é sempre o mesmo — sem risco de descompasso na hidratação.
import type { CSSProperties } from "react";

const STRAND_PATHS = [
  "M6 1 C -1 10, 12 18, 4 27 C -2 34, 9 40, 5 48",
  "M4 1 C 10 8, -2 16, 7 24 C 13 30, 2 36, 8 44",
  "M5 1 C 0 12, 11 14, 3 25 C -1 32, 10 38, 4 46",
  "M6 1 C 12 9, 1 17, 9 26 C 14 33, 3 39, 7 47",
];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STRAND_COUNT = 36;

const strands = Array.from({ length: STRAND_COUNT }, (_, i) => {
  const rand = mulberry32(1000 + i * 37);
  return {
    id: i,
    left: rand() * 96 + 2, // 2%–98%
    top: rand() * 97, // 0%–97% da altura total da página (deixa a base livre para a vassoura)
    rotate: rand() * 70 - 35,
    scale: 0.7 + rand() * 0.9,
    delay: rand() * 3.5,
    duration: 5 + rand() * 4,
    opacity: 0.35 + rand() * 0.35,
    variant: Math.floor(rand() * STRAND_PATHS.length),
    dark: rand() > 0.5,
  };
});

export function HairField() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {strands.map((s) => (
        <svg
          key={s.id}
          viewBox="0 0 14 50"
          width={14 * s.scale}
          height={50 * s.scale}
          className="hair-strand absolute"
          style={
            {
              left: `${s.left}%`,
              top: `${s.top}%`,
              "--hair-rotate": `${s.rotate}deg`,
              "--hair-delay": `${s.delay}s`,
              "--hair-duration": `${s.duration}s`,
              "--hair-opacity": s.opacity,
            } as CSSProperties
          }
        >
          <path
            d={STRAND_PATHS[s.variant]}
            fill="none"
            stroke={s.dark ? "#2a2117" : "#6b5641"}
            strokeWidth={1.4}
            strokeLinecap="round"
          />
        </svg>
      ))}
    </div>
  );
}
