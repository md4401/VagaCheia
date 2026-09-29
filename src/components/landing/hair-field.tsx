"use client";

// Cabelo caindo de verdade: uma "chuva" de fiapos presa à janela (não à
// página), então continua caindo o tempo todo enquanto o visitante rola —
// nunca fica parada. Some assim que o monte no rodapé (hair-sweep.tsx) entra
// na tela: é ali que todo esse cabelo "pousa", pronto pra vassoura empurrar
// pra fora. Posições vêm de um gerador com seed fixa (não Math.random), então
// o HTML do primeiro render no servidor bate com o do cliente.
import { useEffect, useState, type CSSProperties } from "react";

// Formatos variados de corte: fio comprido e ondulado, cacho fechado, tufo
// curto e largo (tesourada), fio fino e reto, cacho solto médio.
const STRAND_VARIANTS = [
  { w: 14, h: 50, d: "M6 1 C -1 10, 12 18, 4 27 C -2 34, 9 40, 5 48" },
  { w: 14, h: 50, d: "M4 1 C 10 8, -2 16, 7 24 C 13 30, 2 36, 8 44" },
  { w: 20, h: 20, d: "M10 2 C 18 4, 18 14, 10 16 C 4 17, 2 10, 6 6 C 8 4, 10 2, 10 2" },
  { w: 26, h: 12, d: "M2 6 C 6 1, 9 11, 13 5 C 16 0, 19 9, 22 4 C 23 3, 24 5, 24 6" },
  { w: 9, h: 58, d: "M4 1 C 1 15, 7 24, 3 37 C 0 47, 6 53, 4 57" },
  { w: 17, h: 17, d: "M8 2 C 14 4, 13 13, 6 15 C 1 16, 0 8, 5 4 C 7 2, 8 2, 8 2" },
  { w: 8, h: 36, d: "M4 1 L 3 12 L 5 22 L 3 35" },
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

const STRAND_COUNT = 15;

const strands = Array.from({ length: STRAND_COUNT }, (_, i) => {
  const rand = mulberry32(2000 + i * 53);
  return {
    id: i,
    left: rand() * 96 + 2, // 2%–98% da largura da janela
    rotate: rand() * 70 - 35,
    scale: 0.6 + rand() * 0.75,
    delay: rand() * 5, // espalha o início — não caem todos juntos
    duration: 3.2 + rand() * 2.6,
    opacity: 0.3 + rand() * 0.35,
    variant: Math.floor(rand() * STRAND_VARIANTS.length),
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
      {strands.map((s) => {
        const v = STRAND_VARIANTS[s.variant];
        return (
          <svg
            key={s.id}
            viewBox={`0 0 ${v.w} ${v.h}`}
            width={v.w * s.scale}
            height={v.h * s.scale}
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
            <path d={v.d} fill="none" stroke={s.dark ? "#2a2117" : "#6b5641"} strokeWidth={1.4} strokeLinecap="round" />
          </svg>
        );
      })}
    </div>
  );
}
