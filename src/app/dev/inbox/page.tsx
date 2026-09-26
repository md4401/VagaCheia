// Simulador de WhatsApp para desenvolvimento e demonstração: mostra as mensagens
// que o sistema "enviou" e deixa responder como se fosse o cliente.
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { connection } from "next/server";
import { ArrowLeft, FastForward, Send } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/components/ui";
import { db } from "@/db";
import { barbers, messages, offers } from "@/db/schema";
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

  // Conversas por telefone: clientes e barbeiros (modo "vagou 16h").
  const threads = (await db.execute(sql`
    SELECT m.phone,
           coalesce(c.name, b.name, m.phone) AS name,
           (b.id IS NOT NULL) AS is_barber,
           max(m.created_at) AS last,
           count(*)::int AS count
    FROM messages m
    LEFT JOIN customers c ON c.organization_id = m.organization_id AND c.phone = m.phone
    LEFT JOIN barbers b ON b.organization_id = m.organization_id AND b.phone = m.phone
    WHERE m.organization_id = ${org.id} AND m.phone IS NOT NULL
    GROUP BY m.phone, c.name, b.name, b.id
    ORDER BY max(m.created_at) DESC
    LIMIT 50`)) as unknown as { phone: string; name: string; is_barber: boolean; last: Date; count: number }[];
  const barberRows = await db
    .select({ name: barbers.name, phone: barbers.phone })
    .from(barbers)
    .where(and(eq(barbers.organizationId, org.id), isNotNull(barbers.phone)));

  const selectedPhone = typeof sp.p === "string" ? sp.p : threads[0]?.phone;
  const selected = threads.find((t) => t.phone === selectedPhone);
  const chat = selected
    ? await db
        .select()
        .from(messages)
        .where(and(eq(messages.organizationId, org.id), eq(messages.phone, selected.phone)))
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
        <div className="flex flex-wrap gap-2">
          {barberRows.length > 0 && (
            <form action={simulateReplyAction} className="flex gap-2">
              <select name="phone" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                {barberRows.map((b) => <option key={b.phone} value={b.phone!}>{b.name}</option>)}
              </select>
              <input name="text" defaultValue="vagou 18h" className="h-9 w-32 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
              <SubmitButton variant="secondary" pendingText="Enviando…">Barbeiro avisa vaga</SubmitButton>
            </form>
          )}
          <form action={runNextWaveAction}>
            <SubmitButton variant="secondary" pendingText="Rodando…"><FastForward className="size-4" /> Rodar próxima onda agora</SubmitButton>
          </form>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[280px_1fr]">
        <ul className="max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white">
          {threads.length === 0 && <li className="p-6 text-sm text-slate-500">Nenhuma mensagem ainda. Cancele um horário na agenda.</li>}
          {threads.map((t) => (
            <li key={t.phone}>
              <Link
                href={`/dev/inbox?p=${t.phone}`}
                className={cn("block border-b border-slate-100 px-4 py-3 hover:bg-slate-50", t.phone === selectedPhone && "bg-slate-100")}
              >
                <p className="text-sm font-medium">
                  {t.name} {t.is_barber && <span className="ml-1 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">barbeiro</span>}
                </p>
                <p className="text-xs text-slate-500">{formatPhone(t.phone)} · {t.count} msgs · {formatTime(new Date(t.last), tz)}</p>
              </Link>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="mx-auto flex h-[70vh] w-full max-w-md flex-col overflow-hidden rounded-[2rem] border-8 border-slate-900 bg-[#efeae2]">
            <div className="bg-[#075e54] px-4 py-3 text-white">
              <p className="text-sm font-semibold">{org.name}</p>
              <p className="text-xs opacity-80">conversa com {selected.name}</p>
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
