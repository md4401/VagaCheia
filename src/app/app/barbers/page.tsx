import { asc, eq } from "drizzle-orm";
import { Badge, Button, Card, CardHeader, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { barbers } from "@/db/schema";
import { requireUser } from "@/modules/auth/session";
import { addBarberAction, toggleBarberAction } from "./actions";

export default async function BarbersPage() {
  const { org } = await requireUser();
  const rows = await db.select().from(barbers).where(eq(barbers.organizationId, org.id)).orderBy(asc(barbers.name));
  return (
    <>
      <PageHeader title="Barbeiros" description="Quem atende na barbearia. Inativos não aparecem na agenda." />
      <Card className="max-w-2xl">
        <CardHeader
          title={`${rows.length} barbeiros`}
          action={
            <form action={addBarberAction} className="flex gap-2">
              <Input name="name" placeholder="Nome" required className="w-44" />
              <Button size="md">Adicionar</Button>
            </form>
          }
        />
        <Table>
          <thead><tr><Th>Nome</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <Td className="font-medium text-slate-900">{b.name}</Td>
                <Td>{b.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                <Td className="text-right">
                  <form action={toggleBarberAction}>
                    <input type="hidden" name="id" value={b.id} />
                    <Button size="sm" variant="ghost">{b.active ? "Desativar" : "Ativar"}</Button>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
