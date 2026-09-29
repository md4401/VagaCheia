import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { Alert, Badge, Card, CardHeader, ExpandableRow, Field, Input, PageHeader, Table, Th } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { StopPropagation } from "@/components/stop-propagation";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { barbers, users } from "@/db/schema";
import { formatPhone } from "@/lib/format";
import { calendarFeedUrl } from "@/lib/urls";
import { requireOwner } from "@/modules/auth/session";
import { listLocations } from "@/modules/locations/service";
import { addBarberAction, inviteBarberAction, toggleBarberAction, updateBarberAction } from "./actions";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function BarbersPage({ searchParams }: PageProps<"/app/barbers">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  let invite: { email: string; password: string } | null = null;
  if (sp.invited) {
    try {
      invite = JSON.parse((await cookies()).get("vc_invite")?.value ?? "null");
    } catch {
      invite = null;
    }
  }
  const rows = await db.select().from(barbers).where(eq(barbers.organizationId, org.id)).orderBy(asc(barbers.name));
  const logins = await db.select({ barberId: users.barberId, email: users.email }).from(users).where(eq(users.organizationId, org.id));
  const loginByBarber = new Map(logins.filter((l) => l.barberId).map((l) => [l.barberId!, l.email]));
  const orgLocations = await listLocations(db, org.id);
  const locationName = new Map(orgLocations.map((l) => [l.id, l.name]));
  const multiLocation = orgLocations.length > 1;
  const filterLocation = typeof sp.location === "string" ? sp.location : "";
  const visibleRows = filterLocation ? rows.filter((b) => b.locationId === filterLocation) : rows;
  return (
    <>
      <PageHeader
        title="Barbeiros"
        description="Com o WhatsApp cadastrado, o barbeiro avisa vagas mandando “vagou 16h” e recebe aviso quando um horário dele é recuperado."
      />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {invite && (
        <div className="mb-4">
          <Alert tone="green">
            Acesso criado para <b>{invite.email}</b>. Senha provisória:{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono">{invite.password}</code>{" "}
            <CopyButton value={invite.password} /> (também enviada por e-mail; anote agora, ela some em 2 minutos).
          </Alert>
        </div>
      )}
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
      <Card>
        <CardHeader
          title={`${visibleRows.length} barbeiros`}
          action={
            <form action={addBarberAction} className="flex flex-wrap gap-2">
              <Input name="name" placeholder="Nome" required className="w-40" />
              <Input name="phone" placeholder="WhatsApp (opcional)" className="w-44" />
              <SubmitButton pendingText="Adicionando…">Adicionar</SubmitButton>
            </form>
          }
        />
        <Table>
          <thead><tr><Th>Barbeiro</Th><Th>WhatsApp</Th><Th>Comissão</Th><Th>Acesso ao app</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {visibleRows.map((b) => (
              <ExpandableRow
                key={b.id}
                colSpan={6}
                summaryClassName="grid cursor-pointer grid-cols-[1fr_auto_auto_auto_auto_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm text-slate-700 marker:content-none sm:px-5 [&::-webkit-details-marker]:hidden"
                summary={
                  <>
                    <span className="flex min-w-0 items-center gap-2">
                      {b.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.photoUrl} alt="" className="size-7 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-500">
                          {b.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="truncate font-medium text-slate-900">{b.name}</span>
                    </span>
                    <span className="hidden text-xs sm:inline">
                      {b.phone ? (
                        formatPhone(b.phone)
                      ) : (
                        <span className="font-medium text-amber-700" title="Sem WhatsApp: não consegue avisar vagas nem receber avisos">
                          Sem WhatsApp
                        </span>
                      )}
                    </span>
                    <span className="tabular hidden text-xs text-slate-500 sm:inline">
                      {b.commissionPercent}%{multiLocation && b.locationId && <span className="ml-1 text-slate-400">· {locationName.get(b.locationId)}</span>}
                    </span>
                    <span className="hidden text-xs sm:inline">
                      {loginByBarber.has(b.id) ? <span className="text-slate-600">{loginByBarber.get(b.id)}</span> : <span className="text-slate-400">sem acesso</span>}
                    </span>
                    <span>{b.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</span>
                    <StopPropagation>
                      <form action={toggleBarberAction} className="text-right">
                        <input type="hidden" name="id" value={b.id} />
                        <SubmitButton
                          size="sm"
                          variant="ghost"
                          confirm={b.active ? "Desativar este barbeiro? Ele deixa de aparecer na agenda." : undefined}
                        >
                          {b.active ? "Desativar" : "Ativar"}
                        </SubmitButton>
                      </form>
                    </StopPropagation>
                  </>
                }
              >
                    <div className="space-y-4 border-b border-slate-100 bg-slate-50 px-4 py-4 sm:px-5">
                      <form action={updateBarberAction} className="grid gap-3 sm:grid-cols-2">
                        <input type="hidden" name="id" value={b.id} />
                        <Field label="Nome"><Input name="name" defaultValue={b.name} required /></Field>
                        <Field label="WhatsApp"><Input name="phone" defaultValue={b.phone ? formatPhone(b.phone) : ""} placeholder="(11) 99999-0000" /></Field>
                        <Field label="Foto (URL)" hint="Cole o link de uma imagem"><Input name="photoUrl" type="url" defaultValue={b.photoUrl ?? ""} placeholder="https://…" /></Field>
                        <Field label="Comissão (%)"><Input name="commissionPercent" type="number" min={0} max={100} defaultValue={b.commissionPercent} /></Field>
                        <Field label="Meta mensal (R$)" hint="Opcional — aparece nos relatórios">
                          <Input name="monthlyGoalCents" inputMode="decimal" defaultValue={b.monthlyGoalCents ? (b.monthlyGoalCents / 100).toFixed(2) : ""} />
                        </Field>
                        {multiLocation && (
                          <Field label="Unidade">
                            <select name="locationId" defaultValue={b.locationId ?? ""} className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm">
                              <option value="">Organização inteira</option>
                              {orgLocations.map((l) => (
                                <option key={l.id} value={l.id}>{l.name}</option>
                              ))}
                            </select>
                          </Field>
                        )}

                        <div className="sm:col-span-2 border-t border-slate-200 pt-3">
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                            <input type="checkbox" name="customHours" defaultChecked={b.openHour !== null || b.workDays !== null} />
                            Este barbeiro tem expediente diferente da barbearia
                          </label>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <Field label="Abre às (h)"><Input name="openHour" type="number" min={0} max={23} defaultValue={b.openHour ?? org.openHour} /></Field>
                            <Field label="Fecha às (h)"><Input name="closeHour" type="number" min={1} max={24} defaultValue={b.closeHour ?? org.closeHour} /></Field>
                          </div>
                          <div className="mt-3">
                            <span className="text-xs font-medium text-slate-700">Dias de trabalho</span>
                            <div className="mt-2 flex flex-wrap gap-3">
                              {DAYS.map((d, i) => (
                                <label key={d} className="flex items-center gap-1.5 text-sm">
                                  <input type="checkbox" name="workDays" value={i} defaultChecked={(b.workDays ?? org.workDays).includes(i)} /> {d}
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="sm:col-span-2"><SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar</SubmitButton></div>
                      </form>

                      {!loginByBarber.has(b.id) && (
                        <div className="border-t border-slate-200 pt-3">
                          <form action={inviteBarberAction} className="flex flex-wrap gap-2">
                            <input type="hidden" name="id" value={b.id} />
                            <Input name="email" type="email" placeholder="e-mail para dar acesso" className="h-8 w-56" required />
                            <SubmitButton size="sm" variant="secondary" pendingText="Convidando…">Convidar</SubmitButton>
                          </form>
                        </div>
                      )}

                      <div className="border-t border-slate-200 pt-3">
                        <p className="text-xs font-medium text-slate-700">Assinar agenda no Google/Apple Calendar</p>
                        <p className="mt-1 text-xs text-slate-500">Link só de leitura — cole em &quot;Adicionar calendário por URL&quot;.</p>
                        <div className="mt-2 flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 font-mono text-xs">{calendarFeedUrl(b.calendarToken)}</code>
                          <CopyButton value={calendarFeedUrl(b.calendarToken)} />
                        </div>
                      </div>
                    </div>
              </ExpandableRow>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
