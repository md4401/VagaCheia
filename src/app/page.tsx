import { ArrowRight, CalendarX2, MessageCircle, Scissors, TrendingUp } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/modules/auth/session";

const steps = [
  { icon: CalendarX2, title: "Vagou um horário", text: "Cancelamento, desistência na confirmação ou horário livre na agenda." },
  { icon: MessageCircle, title: "Oferta no WhatsApp", text: "Os clientes com mais chance de aceitar recebem a vaga, em ondas, sem spam." },
  { icon: TrendingUp, title: "Receita recuperada", text: "Um toque para reservar. Você vê quanto voltou para o caixa — e quanto foi receita nova." },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/app");
  const salesWhatsapp = process.env.SALES_WHATSAPP_NUMBER;
  return (
    <main className="min-h-screen bg-gradient-to-b from-indigo-50/60 via-white to-white">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Scissors className="size-5" /> VagaCheia
          </span>
          <Link
            href="/login"
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            Entrar
          </Link>
        </header>

        <section className="py-14 text-center sm:py-20">
          <span className="inline-flex items-center rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent">
            Feito para barbearias
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl text-3xl font-semibold tracking-tight text-balance text-slate-900 sm:text-5xl">
            Transforme horários vazios em faturamento automaticamente.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-slate-600 sm:text-lg">
            Quando um cliente cancela, o VagaCheia encontra quem tem mais chance de ocupar a vaga e oferece pelo WhatsApp.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-6 font-medium text-white shadow-sm transition-colors hover:bg-slate-800 sm:w-auto"
            >
              Testar 30 dias grátis <ArrowRight className="size-4" />
            </Link>
          </div>
          <p className="mt-3 text-xs text-slate-500">Sem cartão de crédito · Cancele quando quiser</p>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <Card key={title} className="relative p-6">
              <span className="absolute right-5 top-5 text-xs font-medium text-slate-300">0{i + 1}</span>
              <span className="inline-flex size-10 items-center justify-center rounded-lg bg-green-50 text-green-600">
                <Icon className="size-5" />
              </span>
              <h2 className="mt-4 font-semibold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </Card>
          ))}
        </section>

        <footer className="mt-16 border-t border-slate-200 py-8 text-center text-xs text-slate-400">
          VagaCheia · WhatsApp que enche a agenda da sua barbearia
        </footer>
      </div>

      {salesWhatsapp && (
        <a
          href={`https://wa.me/${salesWhatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className="fixed bottom-5 right-5 flex items-center gap-2 rounded-full bg-green-600 px-4 py-3 text-sm font-medium text-white shadow-lg transition-transform hover:scale-105"
        >
          <MessageCircle className="size-4" /> Falar no WhatsApp
        </a>
      )}
    </main>
  );
}
