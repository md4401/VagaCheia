import { asc, eq } from "drizzle-orm";
import { addServiceAction, toggleServiceAction } from "@/app/app/barbers/actions";
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { services } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";

export default async function ServicesPage() {
  const { org } = await requireOwner();
  const rows = await db.select().from(services).where(eq(services.organizationId, org.id)).orderBy(asc(services.name));
  return (
    <>
      <PageHeader title="Serviços" description="Duração e preço definem o tamanho da vaga e a receita recuperada." />
      <div className="grid max-w-4xl gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <Table>
            <thead><tr><Th>Serviço</Th><Th>Duração</Th><Th>Preço</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <Td className="font-medium text-slate-900">{s.name}</Td>
                  <Td className="tabular">{s.durationMin} min</Td>
                  <Td className="tabular">{formatMoney(s.priceCents)}</Td>
                  <Td>{s.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                  <Td className="text-right">
                    <form action={toggleServiceAction}>
                      <input type="hidden" name="id" value={s.id} />
                      <Button size="sm" variant="ghost">{s.active ? "Desativar" : "Ativar"}</Button>
                    </form>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Novo serviço" />
          <form action={addServiceAction} className="space-y-3 p-5">
            <Field label="Nome"><Input name="name" required /></Field>
            <Field label="Duração (min)"><Input name="duration" type="number" min={5} step={5} defaultValue={40} required /></Field>
            <Field label="Preço (R$)"><Input name="price" inputMode="decimal" defaultValue="60" required /></Field>
            <Button>Adicionar</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
