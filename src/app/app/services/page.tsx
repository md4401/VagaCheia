import { asc, eq } from "drizzle-orm";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Alert, Badge, Card, CardHeader, ExpandableRow, Field, Input, PageHeader, Table, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { StopPropagation } from "@/components/stop-propagation";
import { db } from "@/db";
import { services } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { listLocations } from "@/modules/locations/service";
import { addServiceAction, duplicateServiceAction, moveServiceAction, toggleServiceAction, updateServiceAction } from "./actions";

export default async function ServicesPage({ searchParams }: PageProps<"/app/services">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const rows = await db.select().from(services).where(eq(services.organizationId, org.id)).orderBy(asc(services.sortOrder), asc(services.name));
  const orgLocations = await listLocations(db, org.id);
  const locationName = new Map(orgLocations.map((l) => [l.id, l.name]));
  const multiLocation = orgLocations.length > 1;
  const filterLocation = typeof sp.location === "string" ? sp.location : "";
  const visibleRows = filterLocation ? rows.filter((s) => s.locationId === filterLocation) : rows;
  return (
    <>
      <PageHeader title="Serviços" description="Duração e preço definem o tamanho da vaga e a receita recuperada." />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {multiLocation && (
        <form className="mb-4 flex items-center gap-2 text-sm">
          <label htmlFor="location" className="text-slate-500">Unidade</label>
          <select id="location" name="location" defaultValue={filterLocation} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">Todas</option>
            {orgLocations.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <SubmitButton size="sm" variant="secondary">Filtrar</SubmitButton>
        </form>
      )}
      <div className="grid max-w-4xl gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <Table>
            <thead><tr><Th /><Th>Serviço</Th><Th>Duração</Th><Th>Preço</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {visibleRows.map((s, i) => (
                <ExpandableRow
                  key={s.id}
                  colSpan={6}
                  summaryClassName="grid cursor-pointer grid-cols-[auto_1fr_auto_auto_auto_auto] items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-700 marker:content-none [&::-webkit-details-marker]:hidden"
                  summary={
                    <>
                      <StopPropagation className="flex flex-col">
                        <form action={moveServiceAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="direction" value="up" />
                          <button type="submit" disabled={i === 0} className="text-slate-400 hover:text-slate-900 disabled:opacity-20" aria-label="Mover para cima">
                            <ChevronUp className="size-3.5" />
                          </button>
                        </form>
                        <form action={moveServiceAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="direction" value="down" />
                          <button type="submit" disabled={i === visibleRows.length - 1} className="text-slate-400 hover:text-slate-900 disabled:opacity-20" aria-label="Mover para baixo">
                            <ChevronDown className="size-3.5" />
                          </button>
                        </form>
                      </StopPropagation>
                      <span className="min-w-0">
                        <span className="font-medium text-slate-900">{s.name}</span>
                        {s.category && <span className="ml-1.5 text-xs text-slate-400">· {s.category}</span>}
                        {multiLocation && s.locationId && <span className="ml-1.5 text-xs text-slate-400">· {locationName.get(s.locationId)}</span>}
                      </span>
                      <span className="tabular w-20">
                        {s.durationMin} min
                        {s.bufferMin > 0 && <span className="ml-1 text-xs text-slate-400">+{s.bufferMin}</span>}
                      </span>
                      <span className="tabular w-24">
                        {formatMoney(s.priceCents)}
                        {s.peakPriceCents !== null && (
                          <span className="ml-1 text-xs text-slate-400">
                            / {formatMoney(s.peakPriceCents)} pico
                          </span>
                        )}
                      </span>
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
                    </>
                  }
                >
                      <div className="border-b border-slate-100 bg-slate-50 px-5 py-4">
                        <form action={updateServiceAction} className="flex flex-wrap items-end gap-3">
                          <input type="hidden" name="id" value={s.id} />
                          <Field label="Nome"><Input name="name" defaultValue={s.name} required className="w-48" /></Field>
                          <Field label="Categoria" hint="Opcional"><Input name="category" defaultValue={s.category ?? ""} placeholder="Ex.: Cabelo" className="w-32" /></Field>
                          <Field label="Duração (min)">
                            <Input name="duration" type="number" min={5} step={5} defaultValue={s.durationMin} required className="w-28" />
                          </Field>
                          <Field label="Buffer de limpeza (min)" hint="Tempo bloqueado depois do atendimento">
                            <Input name="bufferMin" type="number" min={0} step={5} defaultValue={s.bufferMin} className="w-28" />
                          </Field>
                          <Field label="Preço (R$)">
                            <Input name="price" inputMode="decimal" defaultValue={(s.priceCents / 100).toFixed(2)} required className="w-28" />
                          </Field>
                          <div className="w-full border-t border-slate-200 pt-3">
                            <span className="text-xs font-medium text-slate-700">Horário de pico</span>
                            <p className="mb-2 text-xs text-slate-500">Opcional — cobra um preço diferente dentro dessa faixa de horário.</p>
                            <div className="flex flex-wrap items-end gap-3">
                              <Field label="Das (h)"><Input name="peakStartHour" type="number" min={0} max={23} defaultValue={s.peakStartHour ?? ""} className="w-24" /></Field>
                              <Field label="Até (h)"><Input name="peakEndHour" type="number" min={1} max={24} defaultValue={s.peakEndHour ?? ""} className="w-24" /></Field>
                              <Field label="Preço no pico (R$)">
                                <Input name="peakPrice" inputMode="decimal" defaultValue={s.peakPriceCents !== null ? (s.peakPriceCents / 100).toFixed(2) : ""} className="w-28" />
                              </Field>
                            </div>
                          </div>
                          {multiLocation && (
                            <Field label="Unidade">
                              <select name="locationId" defaultValue={s.locationId ?? ""} className="h-11 w-40 rounded-lg border border-slate-200 px-3 text-sm">
                                <option value="">Organização inteira</option>
                                {orgLocations.map((l) => (
                                  <option key={l.id} value={l.id}>{l.name}</option>
                                ))}
                              </select>
                            </Field>
                          )}
                          <SubmitButton pendingText="Salvando…" variant="secondary">Salvar</SubmitButton>
                        </form>
                      </div>
                </ExpandableRow>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Novo serviço" />
          <form action={addServiceAction} className="space-y-3 p-5">
            <Field label="Nome"><Input name="name" required /></Field>
            <Field label="Categoria" hint="Opcional"><Input name="category" placeholder="Ex.: Cabelo" /></Field>
            <Field label="Duração (min)"><Input name="duration" type="number" min={5} step={5} defaultValue={40} required /></Field>
            <Field label="Buffer de limpeza (min)" hint="Opcional — tempo bloqueado depois do atendimento">
              <Input name="bufferMin" type="number" min={0} step={5} defaultValue={0} />
            </Field>
            <Field label="Preço (R$)"><Input name="price" inputMode="decimal" defaultValue="60" required /></Field>
            <SubmitButton pendingText="Adicionando…">Adicionar</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
