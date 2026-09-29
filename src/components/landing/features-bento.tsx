"use client";

import { motion } from "framer-motion";
import { Bell, Building2, Globe2, Repeat, Sparkles, Timer, Users } from "lucide-react";

const smallFeatures = [
  {
    icon: Timer,
    title: "Lista de espera com prioridade",
    text: "Ninguém aceitou a tempo? Quem está na fila é chamado na ordem certa, sem precisar ligar.",
  },
  {
    icon: Building2,
    title: "Multi-unidade",
    text: "Mais de um endereço? Barbeiros, serviços e agenda organizados por unidade, num só painel.",
  },
  {
    icon: Repeat,
    title: "Pacote de cortes recorrente",
    text: "Venda um pacote de cortes com cobrança automática mensal — ou controle manual, se preferir.",
  },
  {
    icon: Sparkles,
    title: "Relatórios com grupo de controle",
    text: "Uma fatia de clientes nunca recebe oferta, de propósito — assim você vê quanto é receita nova de verdade, não achismo.",
  },
  {
    icon: Bell,
    title: "Aviso no navegador",
    text: "O barbeiro sabe na hora que a vaga dele foi preenchida, mesmo com o WhatsApp fechado.",
  },
];

export function FeaturesBento() {
  return (
    <section id="recursos" className="bg-ink py-24 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-15% 0px" }}
          transition={{ duration: 0.5 }}
          className="max-w-xl"
        >
          <span className="text-xs font-semibold tracking-widest text-brass uppercase">Recursos</span>
          <h2 className="mt-3 font-display text-3xl font-medium text-paper sm:text-4xl">
            Tudo que uma barbearia precisa para não perder horário.
          </h2>
        </motion.div>

        <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-[repeat(3,minmax(0,1fr))] lg:gap-5">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-10% 0px" }}
            transition={{ duration: 0.5 }}
            className="rounded-3xl border border-paper/10 bg-ink-soft p-7 sm:col-span-2 lg:col-span-2 lg:row-span-2"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-whats-green/15 text-whats-green">
              <Users className="size-5" />
            </span>
            <h3 className="mt-5 font-display text-2xl font-medium text-paper">Ranking por afinidade</h3>
            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-paper/65">
              Nem todo cliente tem a mesma chance de aceitar aquele horário. O VagaCheia pontua por histórico,
              horário preferido e proximidade — e manda a oferta em ondas, para os mais prováveis primeiro. Sem
              disparar spam para a lista toda de uma vez.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              {[
                { name: "Marina S.", score: 92 },
                { name: "Pedro A.", score: 78 },
                { name: "Rafael T.", score: 61 },
              ].map((c) => (
                <div key={c.name} className="flex items-center gap-3 text-xs">
                  <span className="w-20 shrink-0 font-medium text-paper/70">{c.name}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper/10">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${c.score}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                      className="h-full rounded-full bg-whats-green"
                    />
                  </div>
                  <span className="font-data w-9 text-right text-paper/50">{c.score}%</span>
                </div>
              ))}
            </div>
          </motion.div>

          {smallFeatures.slice(0, 2).map((f, i) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="rounded-3xl border border-paper/10 bg-ink-soft p-6 lg:row-span-1"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-brass/15 text-brass">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-medium text-paper">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-paper/60">{f.text}</p>
            </motion.div>
          ))}

          {smallFeatures.slice(2, 5).map((f, i) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="rounded-3xl border border-paper/10 bg-ink-soft p-6"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-brass/15 text-brass">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-medium text-paper">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-paper/60">{f.text}</p>
            </motion.div>
          ))}

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-10% 0px" }}
            transition={{ duration: 0.5 }}
            className="flex flex-col gap-4 rounded-3xl border border-paper/10 bg-ink-soft p-7 sm:col-span-2 sm:flex-row sm:items-center sm:gap-6 lg:col-span-3"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-barber-red/15 text-barber-red">
              <Globe2 className="size-6" />
            </span>
            <div>
              <h3 className="font-display text-xl font-medium text-paper">Benchmark entre barbearias</h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-paper/60">
                Veja sua taxa de recuperação de vagas comparada à média de toda a rede VagaCheia — de forma
                agregada e anônima, sem expor o nome ou o número de nenhuma outra barbearia.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
