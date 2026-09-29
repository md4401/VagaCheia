"use client";

import { motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

const items = [
  {
    q: "Preciso instalar algum aplicativo?",
    a: "Não. Tudo roda no WhatsApp que a barbearia já usa e no painel do VagaCheia pelo navegador. O cliente também não instala nada: o link da oferta abre direto, sem cadastro nem senha.",
  },
  {
    q: "Funciona com o meu número de WhatsApp?",
    a: "Sim, usando a WhatsApp Cloud API oficial (da Meta). A conexão é feita em Configurações, com o número que a barbearia já usa para atender.",
  },
  {
    q: "Preciso de cartão de crédito para testar?",
    a: "Não. Você tem 30 dias grátis para usar de verdade, sem pedir cartão. Se decidir não continuar, é só não assinar nenhum plano.",
  },
  {
    q: "Posso cancelar quando quiser?",
    a: "Sim, sem fidelidade nem multa. O plano fica ativo até o fim do período já pago.",
  },
  {
    q: "Os dados dos meus clientes estão seguros?",
    a: "Sim. Cada barbearia só enxerga os próprios dados, clientes podem pedir para sair a qualquer momento (opt-out) e há rotinas de anonimização alinhadas à LGPD.",
  },
];

export function Faq() {
  return (
    <section id="perguntas" className="bg-paper py-24 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-3xl px-5 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-15% 0px" }}
          transition={{ duration: 0.5 }}
        >
          <span className="text-xs font-semibold tracking-widest text-brass uppercase">Perguntas</span>
          <h2 className="mt-3 font-display text-3xl font-medium text-ink sm:text-4xl">O que os donos de barbearia mais perguntam.</h2>
        </motion.div>

        <div className="mt-12 divide-y divide-ink/10 border-t border-b border-ink/10">
          {items.map((item, i) => (
            <motion.details
              key={item.q}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.4, delay: i * 0.05 }}
              className="group py-5"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink marker:content-none">
                {item.q}
                <ChevronDown className="size-4 shrink-0 text-landing-text/50 transition-transform duration-300 group-open:rotate-180" />
              </summary>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-landing-text/75">{item.a}</p>
            </motion.details>
          ))}
        </div>
      </div>
    </section>
  );
}
