"use client";

// Final do site: aqui é onde todo o cabelo que "chove" pela página inteira
// (hair-field.tsx) pousa — o monte cresce bem antes desta seção entrar na
// tela (a chuva já some nesse momento, ver hair-field.tsx). Depois a vassoura
// empurra tudo pra fora: o fechamento do ritual de barbearia.
import { motion } from "framer-motion";

const PILE = [
  { left: 12, size: 30, rotate: -12 },
  { left: 18, size: 22, rotate: 8 },
  { left: 15, size: 34, rotate: -30 },
  { left: 23, size: 20, rotate: 20 },
  { left: 9, size: 26, rotate: 35 },
  { left: 20, size: 26, rotate: -6 },
  { left: 6, size: 18, rotate: 15 },
  { left: 26, size: 28, rotate: -22 },
  { left: 13, size: 18, rotate: 42 },
  { left: 29, size: 22, rotate: 5 },
  { left: 4, size: 20, rotate: -18 },
  { left: 21, size: 16, rotate: 28 },
  { left: 17, size: 24, rotate: -40 },
  { left: 25, size: 16, rotate: 12 },
];

const pileVariants = {
  resting: { x: 0, opacity: 1 },
  swept: (i: number) => ({
    x: 360 + i * 6,
    opacity: 0,
    transition: { duration: 0.7, delay: 0.5 + i * 0.04, ease: "easeIn" as const },
  }),
};

// `left` (não `x`) de propósito: `x` do framer-motion vira transform, cuja %
// é relativa ao próprio tamanho do elemento — pra varrer o container inteiro
// precisa animar a posição de verdade.
const broomVariants = {
  resting: { left: "-4%", rotate: -10 },
  swept: {
    left: ["-4%", "-4%", "62%", "50%"],
    rotate: [-10, -10, -16, -8],
    transition: { duration: 1.9, times: [0, 0.25, 0.9, 1], ease: "easeInOut" as const },
  },
};

export function HairSweep() {
  return (
    <motion.div
      id="hair-floor"
      initial="resting"
      whileInView="swept"
      viewport={{ once: true, margin: "-15% 0px" }}
      className="relative h-40 overflow-hidden bg-ink sm:h-48"
    >
      <div aria-hidden className="absolute inset-x-0 bottom-10 h-px bg-paper/10 sm:bottom-12" />

      {PILE.map((h, i) => (
        <motion.svg
          key={i}
          custom={i}
          variants={pileVariants}
          viewBox="0 0 40 40"
          width={h.size}
          height={h.size}
          className="absolute bottom-8 sm:bottom-10"
          style={{ left: `${h.left}%`, rotate: h.rotate }}
        >
          <path
            d="M6 4 C -2 14, 16 18, 8 28 C 2 35, 14 38, 10 40"
            fill="none"
            stroke="#2a2117"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        </motion.svg>
      ))}

      <motion.svg
        variants={broomVariants}
        viewBox="0 0 60 90"
        width={56}
        height={84}
        className="absolute bottom-6 sm:bottom-8"
        style={{ transformOrigin: "50% 90%" }}
      >
        <line x1="30" y1="0" x2="12" y2="58" stroke="#8a5a2b" strokeWidth={4} strokeLinecap="round" />
        <path d="M4 58 L20 58 L24 86 L0 86 Z" fill="var(--color-blue)" opacity={0.9} />
        <path d="M2 60 L22 60 M0 68 L24 68 M-1 76 L25 76" stroke="var(--color-ink)" strokeWidth={1.2} opacity={0.35} />
      </motion.svg>

      <p className="absolute right-6 bottom-6 max-w-40 text-right text-xs text-paper/40 sm:right-10 sm:bottom-8">
        Chão limpo, agenda cheia.
      </p>
    </motion.div>
  );
}
