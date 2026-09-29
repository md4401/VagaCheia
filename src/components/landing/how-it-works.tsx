"use client";

import { motion } from "framer-motion";
import { CalendarX2, MessageCircle, TrendingUp } from "lucide-react";

const steps = [
  {
    icon: CalendarX2,
    title: "Vagou um horário",
    text: "Cancelamento, desistência na confirmação, ou você mesmo abre um horário livre na agenda em dois cliques.",
  },
  {
    icon: MessageCircle,
    title: "O sistema escolhe quem chamar",
    text: "Um ranking por afinidade (histórico, horário preferido, proximidade) decide quem recebe a oferta primeiro — em ondas, sem mandar mensagem pra lista toda de uma vez.",
  },
  {
    icon: TrendingUp,
    title: "Cliente confirma, você fatura",
    text: "Um toque no link do WhatsApp reserva o horário, sem cadastro nem senha. Ninguém aceitou a tempo? Entra a lista de espera automaticamente.",
  },
];

export function HowItWorks() {
  return (
    <section id="como-funciona" className="bg-paper py-24 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-15% 0px" }}
          transition={{ duration: 0.5 }}
          className="max-w-xl"
        >
          <span className="text-xs font-semibold tracking-widest text-brass uppercase">Como funciona</span>
          <h2 className="mt-3 font-display text-3xl font-medium text-ink sm:text-4xl">
            Da vaga vazia ao horário reservado, em três passos.
          </h2>
        </motion.div>

        <div className="relative mt-16 grid gap-12 lg:grid-cols-3 lg:gap-8">
          <div aria-hidden className="absolute top-8 right-0 left-0 hidden h-px bg-ink/10 lg:block" />
          {steps.map((step, i) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.5, delay: i * 0.15, ease: "easeOut" }}
              className="relative"
            >
              <div className="relative z-10 flex size-16 items-center justify-center rounded-full border-4 border-paper bg-ink text-paper shadow-md">
                <step.icon className="size-6" />
              </div>
              <span className="mt-5 block font-data text-sm text-brass">0{i + 1}</span>
              <h3 className="mt-1.5 font-display text-xl font-medium text-ink">{step.title}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-landing-text/80">{step.text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
