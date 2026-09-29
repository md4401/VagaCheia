"use client";

import { motion } from "framer-motion";

const weekBars = [
  { label: "Seg", lost: 2, filled: 1 },
  { label: "Ter", lost: 1, filled: 1 },
  { label: "Qua", lost: 3, filled: 2 },
  { label: "Qui", lost: 2, filled: 2 },
  { label: "Sex", lost: 4, filled: 3 },
  { label: "Sáb", lost: 3, filled: 2 },
];

export function RoiSection() {
  return (
    <section className="bg-paper py-24 sm:py-28 lg:py-32">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-15% 0px" }}
          transition={{ duration: 0.5 }}
        >
          <span className="text-xs font-semibold tracking-widest text-brass uppercase">Por que funciona</span>
          <h2 className="mt-3 font-display text-3xl font-medium text-ink sm:text-4xl">
            Vaga vazia não avisa que virou prejuízo.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-landing-text/85">
            <strong className="font-semibold text-ink">Exemplo:</strong> uma barbearia com 3 barbeiros e um
            ticket médio de R$ 55 que perde só 2 horários por barbeiro na semana já deixa cerca de{" "}
            <strong className="font-semibold text-ink">R$ 1.430 por mês</strong> na cadeira vazia — sem contar o
            cliente que talvez nem volte.
          </p>
          <p className="mt-4 text-base leading-relaxed text-landing-text/85">
            Cada vaga recuperada é esse dinheiro de volta no caixa, de um cliente que já confiava na casa — sem
            gastar um real a mais tentando atrair alguém novo.
          </p>
          <p className="mt-6 text-xs text-landing-text/50">
            Exemplo ilustrativo com números redondos, só para mostrar a conta — não é uma média de resultado.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, margin: "-10% 0px" }}
          transition={{ duration: 0.55 }}
          className="rounded-3xl border border-ink/10 bg-white p-7 shadow-xl shadow-ink/5 sm:p-8"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-ink">Vagas na semana — exemplo</p>
            <div className="flex items-center gap-4 text-xs text-landing-text/60">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-ink/15" /> perdidas</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-whats-green" /> recuperadas</span>
            </div>
          </div>
          <div className="mt-8 flex h-40 items-end justify-between gap-3">
            {weekBars.map((d, i) => {
              const maxLost = Math.max(...weekBars.map((w) => w.lost));
              const barHeight = (d.lost / maxLost) * 100;
              const filledShare = (d.filled / d.lost) * 100;
              return (
                <div key={d.label} className="flex flex-1 flex-col items-center justify-end gap-2">
                  <motion.div
                    initial={{ height: 0 }}
                    whileInView={{ height: `${barHeight}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.6, delay: i * 0.06, ease: "easeOut" }}
                    style={{ maxHeight: "8rem" }}
                    className="relative flex w-full max-w-9 items-end overflow-hidden rounded-full bg-ink/8"
                  >
                    <motion.div
                      initial={{ height: 0 }}
                      whileInView={{ height: `${filledShare}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.6, delay: 0.35 + i * 0.06, ease: "easeOut" }}
                      className="w-full rounded-full bg-whats-green"
                    />
                  </motion.div>
                  <span className="text-xs text-landing-text/50">{d.label}</span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
