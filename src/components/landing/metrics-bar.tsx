"use client";

import { motion, useInView, animate } from "framer-motion";
import { useEffect, useRef, useState } from "react";

type Stat = { value: number; prefix?: string; suffix?: string; label: string } | { display: string; label: string };

const stats: Stat[] = [
  { value: 1, suffix: "", label: "toque para o cliente confirmar — sem senha, sem app" },
  { display: "Na hora", label: "a oferta sai pelo WhatsApp assim que a vaga abre" },
  { value: 30, suffix: " dias", label: "grátis para testar, sem pedir cartão de crédito" },
  { display: "∞", label: "campanhas de recuperação por mês, em qualquer plano" },
];

function Counter({ value, suffix, prefix }: { value: number; suffix?: string; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, {
      duration: 1.1,
      ease: "easeOut",
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
  }, [inView, value]);

  return (
    <span ref={ref} className="tabular">
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

export function MetricsBar() {
  return (
    <section className="border-b border-ink/5 bg-paper py-14 sm:py-16">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-5 sm:px-6 lg:grid-cols-4 lg:gap-10">
        {stats.map((s, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-10% 0px" }}
            transition={{ duration: 0.45, delay: i * 0.08, ease: "easeOut" }}
          >
            <p className="font-display text-4xl font-medium text-ink sm:text-5xl">
              {"value" in s ? <Counter value={s.value} suffix={s.suffix} prefix={s.prefix} /> : s.display}
            </p>
            <p className="mt-2 text-sm leading-snug text-landing-text/80">{s.label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
