// Campanha manual de reativação: o dono escolhe clientes sumidos e dispara
// um convite pelo WhatsApp para voltarem — sem depender de uma vaga cancelada.
import { sql } from "drizzle-orm";
import { Send } from "lucide-react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Badge, Card, CardHeader, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { requireOwner } from "@/modules/auth/session";
import { classifyRecovery } from "@/modules/ranking/score";
import { sendReactivationAction } from "./actions";

type Row = {
  id: string;
  name: string;
  phone: string;
  visits: number;
  last_visit: Date | null;
  median_gap: number | null;
  last_reactivation_sent: Date | null;
};

const COOLDOWN_DAYS = 30;

export default async function ReactivationPage({ searchParams }: PageProps<"/app/reactivation">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const rows = (await db.execute(sql`
    WITH visits AS (
      SELECT customer_id, starts_at,
             extract(epoch FROM starts_at - lag(starts_at) OVER (PARTITION BY customer_id ORDER BY starts_at)) / 86400 AS gap
      FROM appointments
      WHERE organization_id = ${org.id} AND status = 'completed' AND customer_id IS NOT NULL
    )
    SELECT c.id, c.name, c.phone,
           (SELECT count(*) FROM visits v WHERE v.customer_id = c.id)::int AS visits,
           (SELECT max(starts_at) FROM visits v WHERE v.customer_id = c.id) AS last_visit,
           (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) FROM visits v WHERE v.customer_id = c.id AND gap IS NOT NULL) AS median_gap,
           (SELECT max(m.created_at) FROM messages m WHERE m.customer_id = c.id AND m.kind = 'reactivation') AS last_reactivation_sent
    FROM customers c
    WHERE c.organization_id = ${org.id} AND c.deleted_at IS NULL AND c.opted_in AND c.opted_out_at IS NULL
    ORDER BY c.name
    LIMIT 500`)) as unknown as Row[];

  const now = new Date().getTime();
  const eligible = rows.filter((c) => {
    if (c.visits === 0) return false;
    const daysSince = c.last_visit ? (now - new Date(c.last_visit).getTime()) / 86_400_000 : null;
    if (classifyRecovery({ visits: c.visits, avgIntervalDays: c.median_gap, daysSinceLast: daysSince }) !== "reactivation") return false;
    if (c.last_reactivation_sent && (now - new Date(c.last_reactivation_sent).getTime()) / 86_400_000 < COOLDOWN_DAYS) return false;
    return true;
  });

  return (
    <>
      <PageHeader
        title="Reativação em massa"
        description="Clientes sumidos que aceitam receber avisos. Um convite por WhatsApp, sem esperar uma vaga cancelar."
      />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {typeof sp.sent === "string" && (
        <div className="mb-4"><Alert tone="green">{sp.sent} {sp.sent === "1" ? "mensagem enviada" : "mensagens enviadas"}.</Alert></div>
      )}
      <Card>
        <CardHeader
          title={`${eligible.length} clientes elegíveis`}
          subtitle={`Sumidos com opt-in, sem convite de reativação nos últimos ${COOLDOWN_DAYS} dias`}
        />
        {eligible.length === 0 ? (
          <Empty>Nenhum cliente sumido pronto para receber convite agora.</Empty>
        ) : (
          <form action={sendReactivationAction}>
            <Table>
              <thead>
                <tr>
                  <Th>
                    <input type="checkbox" id="reactivation-select-all" className="size-4 rounded border-slate-300" />
                  </Th>
                  <Th>Cliente</Th>
                  <Th>Última visita</Th>
                  <Th>Ciclo</Th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((c) => {
                  const daysSince = c.last_visit ? (now - new Date(c.last_visit).getTime()) / 86_400_000 : null;
                  return (
                    <tr key={c.id}>
                      <Td><input type="checkbox" name="customerId" value={c.id} defaultChecked className="reactivation-check size-4 rounded border-slate-300" /></Td>
                      <Td className="font-medium">{c.name}</Td>
                      <Td className="tabular text-xs">
                        {daysSince === null ? "—" : `há ${Math.round(daysSince)} dias`}
                        {c.last_reactivation_sent && <span className="ml-1.5"><Badge tone="slate">já convidado antes</Badge></span>}
                      </Td>
                      <Td className="tabular text-xs">{c.median_gap ? `${Math.round(c.median_gap)} dias` : "—"}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="border-t border-slate-100 p-4 sm:p-5">
              <SubmitButton pendingText="Enviando…" confirm={`Enviar convite de reativação para os clientes selecionados?`}>
                <Send className="size-4" /> Enviar convite
              </SubmitButton>
            </div>
          </form>
        )}
      </Card>
      <script
        // Marca/desmarca todos: um toque pequeno de UX que não precisa de Client Component dedicado.
        dangerouslySetInnerHTML={{
          __html: `document.getElementById('reactivation-select-all')?.addEventListener('change', (e) => {
            document.querySelectorAll('.reactivation-check').forEach((el) => { el.checked = e.target.checked; });
          });`,
        }}
      />
    </>
  );
}
