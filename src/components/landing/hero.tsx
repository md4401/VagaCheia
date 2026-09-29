"use client";

import { motion } from "framer-motion";
import { ArrowRight, Check, MessageCircle, Scissors } from "lucide-react";
import Link from "next/link";

const bubbles = [
  { from: "shop" as const, text: "Vagou 15h com o Lucas hoje. Quer ficar com o horário? 💈" },
  { from: "customer" as const, text: "Quero sim!" },
  { from: "shop" as const, text: "Fechado! Te esperamos às 15h. ✅" },
];

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.55, delayChildren: 0.4 } },
};
const bubbleVariant = {
  hidden: { opacity: 0, y: 14, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: "easeOut" as const } },
};

export function Hero({ salesWhatsapp }: { salesWhatsapp?: string }) {
  return (
    <section className="relative overflow-hidden bg-ink pt-28 pb-20 sm:pt-36 sm:pb-28 lg:pt-44 lg:pb-32">
      {/* Glow ambiente atrás do mockup — sutil, não decorativo demais. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/4 right-[-10%] size-[36rem] rounded-full bg-brass/20 blur-[120px] lg:right-[5%]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-[-15%] size-[26rem] rounded-full bg-whats-green/10 blur-[100px]"
      />

      {/* Assinatura: listra de poste de barbearia como borda viva do hero (desktop = vertical, mobile = horizontal). */}
      <div aria-hidden className="barber-pole absolute inset-y-0 right-0 hidden w-2 lg:block" />
      <div aria-hidden className="barber-pole absolute inset-x-0 bottom-0 h-1.5 lg:hidden" />

      <div className="relative mx-auto grid max-w-6xl gap-14 px-5 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-brass/30 bg-brass/10 px-4 py-1.5 text-xs font-semibold tracking-wide text-brass uppercase">
            <Scissors className="size-3.5" /> Toda vaga vazia é dinheiro
          </span>
          <h1 className="mt-6 max-w-xl font-display text-4xl leading-[1.08] font-medium text-balance text-paper sm:text-5xl lg:text-6xl">
            Sua agenda furada vira faturamento <span className="italic text-brass">antes do fim do dia.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-paper/70 sm:text-lg">
            Quando um cliente cancela, o VagaCheia acha na hora quem tem mais chance de aceitar aquele horário
            e manda a oferta direto no WhatsApp. Um toque para reservar — sem cadastro, sem senha, sem app.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/signup"
              className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-brass px-7 text-base font-semibold text-ink shadow-[0_8px_30px_-8px_rgba(200,155,60,0.6)] transition-transform hover:scale-[1.03] sm:h-14"
            >
              Testar 30 dias grátis <ArrowRight className="size-4" />
            </Link>
            {salesWhatsapp && (
              <a
                href={`https://wa.me/${salesWhatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-full border border-paper/20 px-7 text-base font-medium text-paper transition-colors hover:bg-paper/10 sm:h-14"
              >
                <MessageCircle className="size-4" /> Falar no WhatsApp
              </a>
            )}
          </div>
          <p className="mt-4 text-xs text-paper/50">Sem cartão de crédito · Cancele quando quiser · Ativa em minutos</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30, rotate: -1.5 }}
          animate={{ opacity: 1, y: 0, rotate: -1.5 }}
          transition={{ duration: 0.7, ease: "easeOut", delay: 0.15 }}
          className="relative mx-auto w-full max-w-sm lg:mx-0"
        >
          <div className="rounded-[28px] border border-paper/10 bg-ink-soft/80 p-3 shadow-2xl backdrop-blur">
            <div className="flex items-center gap-2.5 border-b border-paper/10 px-3 pt-2 pb-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-whats-green/15 text-whats-green">
                <Scissors className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-paper">Barbearia Nova Era</p>
                <p className="text-xs text-paper/50">via WhatsApp</p>
              </div>
            </div>
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="flex flex-col gap-2.5 p-3 pt-4"
            >
              {bubbles.map((b, i) => (
                <motion.div
                  key={i}
                  variants={bubbleVariant}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-snug ${
                    b.from === "shop"
                      ? "self-start rounded-tl-sm bg-[#202c33] text-paper/90"
                      : "self-end rounded-tr-sm bg-whats-green/90 text-ink"
                  }`}
                >
                  {b.text}
                </motion.div>
              ))}
              <motion.div
                variants={bubbleVariant}
                className="mt-1 flex items-center gap-1.5 self-start pl-1 text-xs font-medium text-whats-green"
              >
                <Check className="size-3.5" /> Horário confirmado — receita recuperada
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
