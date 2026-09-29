import { desc, eq } from "drizzle-orm";
import { Badge, Card, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";
import { formatLongDate, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import type { AuditAction } from "@/modules/audit/log";

const LABELS: Record<AuditAction, string> = {
  "customer.anonymized": "Removeu dados pessoais de cliente",
  "service.price_changed": "Mudou o preço de um serviço",
  "subscription.cancelled": "Cancelou a assinatura",
  "barber.deactivated": "Desativou um barbeiro",
  "campaign.force_closed": "Encerrou campanhas emperradas em lote",
};

function describe(action: string, metadata: Record<string, unknown>) {
  if (action === "service.price_changed" && typeof metadata.from === "number" && typeof metadata.to === "number") {
    return `De R$ ${(metadata.from / 100).toFixed(2)} para R$ ${(metadata.to / 100).toFixed(2)}`;
  }
  if (action === "barber.deactivated" && typeof metadata.name === "string") return metadata.name;
  if (action === "campaign.force_closed" && typeof metadata.count === "number") return `${metadata.count} campanha(s)`;
  return null;
}

export default async function AuditPage() {
  const { org } = await requireOwner();
  const tz = org.timezone;
  const rows = await db
    .select({ log: auditLog, userName: users.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.userId))
    .where(eq(auditLog.organizationId, org.id))
    .orderBy(desc(auditLog.createdAt))
    .limit(100);

  return (
    <>
      <PageHeader title="Auditoria" description="Ações sensíveis feitas na conta — dinheiro e dados de cliente. Últimos 100 registros." />
      <Card className="max-w-4xl">
        {rows.length === 0 ? (
          <Empty>Nenhuma ação sensível registrada ainda.</Empty>
        ) : (
          <Table>
            <thead><tr><Th>Quando</Th><Th>Quem</Th><Th>Ação</Th><Th>Detalhe</Th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const action = r.log.action as AuditAction;
                const detail = describe(r.log.action, r.log.metadata);
                return (
                  <tr key={r.log.id}>
                    <Td className="text-xs">
                      {formatLongDate(r.log.createdAt, tz)} · {formatTime(r.log.createdAt, tz)}
                    </Td>
                    <Td className="text-xs">{r.userName ?? <Badge tone="slate">sistema</Badge>}</Td>
                    <Td className="text-sm">{LABELS[action] ?? r.log.action}</Td>
                    <Td className="text-xs text-slate-500">{detail ?? "—"}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
