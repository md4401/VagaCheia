import { asc, eq } from "drizzle-orm";
import { Alert, Badge, Card, CardHeader, Field, Input, PageHeader, Table, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { StopPropagation } from "@/components/stop-propagation";
import { db } from "@/db";
import { services } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { addServiceAction, duplicateServiceAction, toggleServiceAction, updateServiceAction } from "./actions";

export default async function ServicesPage({ searchParams }: PageProps<"/app/services">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const rows = await db.select().from(services).where(eq(services.organizationId, org.id)).orderBy(asc(services.name));
  return (
    <>
      <PageHeader title="Serviços" description="Duração e preço definem o tamanho da vaga e a receita recuperada." />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      <div className="grid max-w-4xl gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <Table>
            <thead><tr><Th>Serviço</Th><Th>Duração</Th><Th>Preço</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td colSpan={5} className="p-0">
                    <details>
                      <summary className="grid cursor-pointer grid-cols-[1fr_auto_auto_auto_auto] items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-700 marker:content-none [&::-webkit-details-marker]:hidden">
                        <span className="font-medium text-slate-900">{s.name}</span>
                        <span className="tabular w-20">{s.durationMin} min</span>
                        <span className="tabular w-24">{formatMoney(s.priceCents)}</span>
                        <span>{s.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</span>
                        <StopPropagation className="flex justify-end gap-1 text-right">
                          <form action={duplicateServiceAction}>
                            <input type="hidden" name="id" value={s.id} />
                            <SubmitButton size="sm" variant="ghost" pendingText="Duplicando…">
                              Duplicar
                            </SubmitButton>
                          </form>
                          <form action={toggleServiceAction}>
                            <input type="hidden" name="id" value={s.id} />
                            <SubmitButton
                              size="sm"
                              variant="ghost"
                              confirm={s.active ? "Desativar este serviço? Ele deixa de aparecer na agenda." : undefined}
                            >
                              {s.active ? "Desativar" : "Ativar"}
                            </SubmitButton>
                          </form>
                        </StopPropagation>
                      </summary>
                      <div className="border-b border-slate-100 bg-slate-50 px-5 py-4">
                        <form action={updateServiceAction} className="flex flex-wrap items-end gap-3">
                          <input type="hidden" name="id" value={s.id} />
                          <Field label="Nome"><Input name="name" defaultValue={s.name} required className="w-48" /></Field>
                          <Field label="Duração (min)">
                            <Input name="duration" type="number" min={5} step={5} defaultValue={s.durationMin} required className="w-28" />
                          </Field>
                          <Field label="Preço (R$)">
                            <Input name="price" inputMode="decimal" defaultValue={(s.priceCents / 100).toFixed(2)} required className="w-28" />
                          </Field>
                          <SubmitButton pendingText="Salvando…" variant="secondary">Salvar</SubmitButton>
                        </form>
                      </div>
                    </details>
                  </td>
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
            <SubmitButton pendingText="Adicionando…">Adicionar</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
