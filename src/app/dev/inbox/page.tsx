// Simulador de WhatsApp para desenvolvimento e demonstração: mostra as mensagens
// que o sistema "enviou" e deixa responder como se fosse o cliente.
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { connection } from "next/server";
import { ArrowLeft, FastForward, Send } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, cn } from "@/components/ui";
import { db } from "@/db";
import { customers, messages, offers } from "@/db/schema";
import { devInboxEnabled } from "@/lib/dev";
import { formatPhone } from "@/lib/format";
import { formatTime } from "@/lib/time";
import { requireUser } from "@/modules/auth/session";
import { runNextWaveAction, simulateReplyAction } from "./actions";

export default async function DevInboxPage({ searchParams }: PageProps<"/dev/inbox">) {
  await connection(); // decide em runtime (ENABLE_DEV_INBOX), não no build
  if (!devInboxEnabled()) notFound();
  const { org } = await requireUser();
  const sp = await searchParams;
  const tz = org.timezone;

  const threads = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      last: sql<Date>`max(${messages.createdAt})`.mapWith((v) => new Date(v)),
      count: sql<number>`count(*)::int`,
    })
    .from(messages)
    .innerJoin(customers, eq(customers.id, messages.customerId))
    .where(eq(messages.organizationId, org.id))
    .groupBy(customers.id)
    .orderBy(desc(sql`max(${messages.createdAt})`))
    .limit(50);

  const selectedId = typeof sp.c === "string" ? sp.c : threads[0]?.id;
  const selected = threads.find((t) => t.id === selectedId);
  const chat = selected
    ? await db
        .select()
        .from(messages)
        .where(and(eq(messages.organizationId, org.id), eq(messages.customerId, selected.id)))
        .orderBy(asc(messages.createdAt))
    : [];
  // Status de cada oferta, para mostrar no balão e desabilitar botões que já não valem.
  const tokens = chat.flatMap((m) => m.buttons.map((b) => b.id.split(":")[1])).filter(Boolean);
  const offerRows = tokens.length
    ? await db.select({ token: offers.token, status: offers.status }).from(offers).where(inArray(offers.token, tokens))
    : [];
  const offerStatus = new Map(offerRows.map((o) => [o.token, o.status]));
  const answered = new Set(chat.filter((m) => m.direction === "in").map((m) => m.body));
  const OFFER_LABEL: Record<string, string> = {
    accepted: "Oferta: reservou",
    lost: "Oferta: chegou tarde",
    declined: "Oferta: recusou",
    expired: "Oferta encerrada",
  };

  return (
    <div className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="mx-auto mb-4 flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/app" className="mb-1 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
            <ArrowLeft className="size-4" /> Voltar ao painel
          </Link>
          <h1 className="text-xl font-semibold">Simulador de WhatsApp</h1>
          <p className="text-sm text-slate-500">Mensagens do provedor “dev”. Responda como se fosse o cliente.</p>
        </div>
        <form action={runNextWaveAction}>
          <Button variant="secondary"><FastForward className="size-4" /> Rodar próxima onda agora</Button>
        </form>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[280px_1fr]">
        <ul className="max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white">
          {threads.length === 0 && <li className="p-6 text-sm text-slate-500">Nenhuma mensagem ainda. Cancele um horário na agenda.</li>}
          {threads.map((t) => (
            <li key={t.id}>
              <Link
                href={`/dev/inbox?c=${t.id}`}
                className={cn("block border-b border-slate-100 px-4 py-3 hover:bg-slate-50", t.id === selectedId && "bg-slate-100")}
              >
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-xs text-slate-500">{formatPhone(t.phone)} · {t.count} msgs · {formatTime(t.last, tz)}</p>
              </Link>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="mx-auto flex h-[70vh] w-full max-w-md flex-col overflow-hidden rounded-[2rem] border-8 border-slate-900 bg-[#efeae2]">
            <div className="bg-[#075e54] px-4 py-3 text-white">
              <p className="text-sm font-semibold">{org.name}</p>
              <p className="text-xs opacity-80">para {selected.name}</p>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {chat.map((m) => (
                <div key={m.id} className={cn("flex", m.direction === "in" ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm", m.direction === "in" ? "bg-[#d9fdd3]" : "bg-white")}>
                    <p className="whitespace-pre-wrap">{m.body}</p>
                    <p className="mt-1 text-right text-[10px] text-slate-400">
                      {formatTime(m.createdAt, tz)} {m.status === "failed" && "· falhou"}
                    </p>
                    {m.kind === "offer" && OFFER_LABEL[offerStatus.get(m.buttons[0]?.id.split(":")[1]) ?? ""] && (
                      <p className="mt-1 text-[11px] font-medium text-slate-500">
                        {OFFER_LABEL[offerStatus.get(m.buttons[0].id.split(":")[1])!]}
                      </p>
                    )}
                    {m.buttons.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                        {m.buttons.map((b) => (
                          <form key={b.id} action={simulateReplyAction}>
                            <input type="hidden" name="phone" value={selected.phone} />
                            <input type="hidden" name="buttonId" value={b.id} />
                            <button
                              disabled={
                                answered.has(b.id) ||
                                (m.kind === "offer" && !["sent", "clicked"].includes(offerStatus.get(b.id.split(":")[1]) ?? ""))
                              }
                              className="w-full rounded py-1.5 text-center text-sm font-medium text-[#027eb5] hover:bg-slate-50 disabled:text-slate-400"
                            >
                              {b.title}
                            </button>
                          </form>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form action={simulateReplyAction} className="flex gap-2 bg-[#f0f0f0] p-2">
              <input type="hidden" name="phone" value={selected.phone} />
              <input name="text" placeholder="Mensagem (ex.: PARAR)" className="flex-1 rounded-full bg-white px-4 text-sm outline-none" />
              <button className="flex size-9 items-center justify-center rounded-full bg-[#00a884] text-white" aria-label="Enviar">
                <Send className="size-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
