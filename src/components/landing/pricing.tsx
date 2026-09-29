"use client";

import { motion } from "framer-motion";
import { Check } from "lucide-react";
import Link from "next/link";

// Espelha src/modules/billing/plans.ts — mude os dois juntos se o preço mudar.
const plans = [
  {
    key: "start",
    name: "Start",
    priceCents: 7900,
    description: "Até 2 barbeiros",
    features: ["Campanhas de recuperação ilimitadas", "Lista de espera e confirmação automática", "Relatório semanal de receita"],
    highlight: false,
  },
  {
    key: "pro",
    name: "Pro",
    priceCents: 14900,
    description: "Até 5 barbeiros",
    features: [
      "Tudo do Start",
      "Multi-unidade e benchmark entre barbearias",
      "Pacote de cortes com cobrança recorrente",
      "Push no navegador para os barbeiros",
    ],
    highlight: true,
  },
  {
    key: "business",
    name: "Business",
    priceCents: 29900,
    description: "Barbeiros ilimitados",
    features: ["Tudo do Pro", "Barbeiros ilimitados", "Integração via API para outros sistemas"],
    highlight: false,
  },
];

function formatMoney(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
}

export function Pricing() {
  return (
    <section id="precos" className="bg-paper py-24 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-15% 0px" }}
          transition={{ duration: 0.5 }}
          className="mx-auto max-w-xl text-center"
        >
          <span className="text-xs font-semibold tracking-widest text-blue uppercase">Preços</span>
          <h2 className="mt-3 font-display text-3xl font-medium text-ink sm:text-4xl">Um plano para cada tamanho de barbearia.</h2>
          <p className="mt-4 text-base text-landing-text/75">
            Sem fidelidade, sem letra miúda. Todos os planos começam com 30 dias grátis, sem cartão de crédito.
          </p>
        </motion.div>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan, i) => (
            <motion.div
              key={plan.key}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.5, delay: i * 0.1, ease: "easeOut" }}
              className={`relative flex flex-col rounded-3xl border p-7 sm:p-8 ${
                plan.highlight
                  ? "border-ink bg-ink text-paper shadow-2xl lg:-translate-y-3"
                  : "border-ink/10 bg-white text-ink"
              } ${plan.key === "business" ? "sm:col-span-2 lg:col-span-1" : ""}`}
            >
              {plan.highlight && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue px-3 py-1 text-xs font-semibold text-paper">
                  Mais escolhido
                </span>
              )}
              <p className={`font-display text-xl font-medium ${plan.highlight ? "text-paper" : "text-ink"}`}>{plan.name}</p>
              <p className={`mt-1 text-sm ${plan.highlight ? "text-paper/60" : "text-landing-text/60"}`}>{plan.description}</p>
              <p className="mt-5 tabular">
                <span className="font-display text-4xl font-medium">{formatMoney(plan.priceCents)}</span>
                <span className={`text-sm ${plan.highlight ? "text-paper/50" : "text-landing-text/50"}`}>/mês</span>
              </p>
              <ul className={`mt-6 flex-1 space-y-3 text-sm ${plan.highlight ? "text-paper/80" : "text-landing-text/80"}`}>
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className={`mt-0.5 size-4 shrink-0 ${plan.highlight ? "text-blue" : "text-whats-green"}`} />
                    {f}
                  </li>
                ))}
              </ul>
              <Link
                href="/signup"
                className={`mt-7 flex h-12 items-center justify-center rounded-full text-sm font-semibold transition-transform hover:scale-[1.02] ${
                  plan.highlight ? "bg-blue text-paper" : "bg-ink text-paper"
                }`}
              >
                Testar 30 dias grátis
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
