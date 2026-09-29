"use client";

// Final do site: a vassoura varre o cabelo que "caiu" a página inteira
// (hair-field.tsx) — o fechamento do ritual de barbearia, bem antes do rodapé.
import { motion } from "framer-motion";

const PILE = [
  { left: 14, size: 30, rotate: -12 },
  { left: 20, size: 24, rotate: 8 },
  { left: 17, size: 34, rotate: -30 },
  { left: 25, size: 22, rotate: 20 },
  { left: 11, size: 26, rotate: 35 },
  { left: 22, size: 28, rotate: -6 },
  { left: 8, size: 20, rotate: 15 },
];

const pileVariants = {
  resting: { x: 0, opacity: 1 },
  swept: (i: number) => ({
    x: 340 + i * 6,
    opacity: 0,
    transition: { duration: 0.7, delay: 0.15 + i * 0.05, ease: "easeIn" as const },
  }),
};

// `left` (não `x`) de propósito: `x` do framer-motion vira transform, cuja %
// é relativa ao próprio tamanho do elemento — pra varrer o container inteiro
// precisa animar a posição de verdade.
const broomVariants = {
  resting: { left: "-4%", rotate: -10 },
  swept: {
    left: ["-4%", "62%", "50%"],
    rotate: [-10, -16, -8],
    transition: { duration: 1.5, times: [0, 0.75, 1], ease: "easeInOut" as const },
  },
};

export function HairSweep() {
  return (
    <motion.div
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
