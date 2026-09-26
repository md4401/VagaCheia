import { ArrowRight, CalendarX2, MessageCircle, Scissors, TrendingUp } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/session";

const steps = [
  { icon: CalendarX2, title: "Vagou um horário", text: "Cancelamento, desistência na confirmação ou horário livre na agenda." },
  { icon: MessageCircle, title: "Oferta no WhatsApp", text: "Os clientes com mais chance de aceitar recebem a vaga, em ondas, sem spam." },
  { icon: TrendingUp, title: "Receita recuperada", text: "Um toque para reservar. Você vê quanto voltou para o caixa — e quanto foi receita nova." },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/app");
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-lg font-semibold">
          <Scissors className="size-5" /> VagaCheia
        </span>
        <Link href="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          Entrar
        </Link>
      </header>
      <section className="py-20 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Transforme horários vazios em faturamento automaticamente.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-slate-600">
          Quando um cliente cancela, o VagaCheia encontra quem tem mais chance de ocupar a vaga e oferece pelo WhatsApp.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/signup" className="inline-flex h-12 items-center gap-2 rounded-lg bg-slate-900 px-6 font-medium text-white hover:bg-slate-800">
            Testar 30 dias grátis <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {steps.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-xl border border-slate-200 bg-white p-6">
            <Icon className="mb-4 size-6 text-green-600" />
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-2 text-sm text-slate-600">{text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
