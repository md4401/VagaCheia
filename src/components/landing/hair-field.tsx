"use client";

// Cabelo caindo de verdade: uma "chuva" de fiapos presa à janela (não à
// página), então continua caindo o tempo todo enquanto o visitante rola —
// nunca fica parada. Some assim que o monte no rodapé (hair-sweep.tsx) entra
// na tela: é ali que todo esse cabelo "pousa", pronto pra vassoura empurrar
// pra fora. Posições vêm de um gerador com seed fixa (não Math.random), então
// o HTML do primeiro render no servidor bate com o do cliente.
import { useEffect, useState, type CSSProperties } from "react";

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

const STRAND_COUNT = 26;

const strands = Array.from({ length: STRAND_COUNT }, (_, i) => {
  const rand = mulberry32(2000 + i * 53);
  return {
    id: i,
    left: rand() * 96 + 2, // 2%–98% da largura da janela
    rotate: rand() * 60 - 30,
    scale: 0.65 + rand() * 0.85,
    delay: rand() * 9, // espalha o início — não caem todos juntos
    duration: 7 + rand() * 6,
    opacity: 0.3 + rand() * 0.35,
    variant: Math.floor(rand() * STRAND_PATHS.length),
    dark: rand() > 0.5,
  };
});

export function HairField() {
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const sentinel = document.getElementById("hair-floor");
    if (!sentinel) return;
    const observer = new IntersectionObserver(([entry]) => setLanded(entry.isIntersecting), {
      rootMargin: "0px 0px -10% 0px",
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-0 z-20 overflow-hidden transition-opacity duration-700 ${
        landed ? "opacity-0" : "opacity-100"
      }`}
    >
      {strands.map((s) => (
        <svg
          key={s.id}
          viewBox="0 0 14 50"
          width={14 * s.scale}
          height={50 * s.scale}
          className="hair-rain absolute top-0"
          style={
            {
              left: `${s.left}%`,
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
