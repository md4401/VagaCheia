"use client";

import { motion } from "framer-motion";
import { ArrowRight, MessageCircle } from "lucide-react";
import Link from "next/link";

export function FinalCta({ salesWhatsapp }: { salesWhatsapp?: string }) {
  return (
    <section className="relative overflow-hidden bg-ink py-24 sm:py-28">
      <div aria-hidden className="barber-pole absolute inset-x-0 top-0 h-1.5" />
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 size-[40rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass/10 blur-[140px]"
      />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-15% 0px" }}
        transition={{ duration: 0.5 }}
        className="relative mx-auto max-w-2xl px-5 text-center sm:px-6"
      >
        <h2 className="font-display text-3xl leading-tight font-medium text-balance text-paper sm:text-4xl lg:text-5xl">
          Pare de deixar horário vazio virar <span className="italic text-brass">prejuízo silencioso.</span>
        </h2>
        <p className="mt-5 text-base text-paper/65 sm:text-lg">
          30 dias grátis, sem cartão de crédito. Configura em minutos, no WhatsApp que sua barbearia já usa.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/signup"
            className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brass px-8 text-base font-semibold text-ink shadow-[0_8px_30px_-8px_rgba(200,155,60,0.6)] transition-transform hover:scale-[1.03] sm:w-auto"
          >
            Testar 30 dias grátis <ArrowRight className="size-4" />
          </Link>
          {salesWhatsapp && (
            <a
              href={`https://wa.me/${salesWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full border border-paper/20 px-8 text-base font-medium text-paper transition-colors hover:bg-paper/10 sm:w-auto"
            >
              <MessageCircle className="size-4" /> Falar no WhatsApp
            </a>
          )}
        </div>
      </motion.div>
    </section>
  );
}
