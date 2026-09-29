import { and, desc, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { formatPhone } from "@/lib/format";
import { formatDayLabel } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { offerMessage } from "@/modules/messaging/copy";
import { listLocations } from "@/modules/locations/service";
import {
  createApiKeyAction,
  createLocationAction,
  deleteLocationAction,
  revokeApiKeyAction,
  saveSettingsAction,
  testWhatsAppAction,
} from "./actions";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function SettingsPage({ searchParams }: PageProps<"/app/settings">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const orgLocations = await listLocations(db, org.id);
  const keys = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.organizationId, org.id), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
  const newKey = sp.key ? (await cookies()).get("vc_new_key")?.value : undefined;
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();
  const preview = offerMessage("5511999999999", {
    customerName: "Cliente",
    barberName: "Lucas",
    serviceName: "Corte",
    priceCents: 6000,
    startsAt: new Date(now.getTime() + 3 * 3_600_000),
    timezone: org.timezone,
    shopName: org.name,
    token: "exemplo",
  });
  return (
    <>
      <PageHeader title="Configurações" />
      <form action={saveSettingsAction} className="max-w-2xl space-y-6">
        {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
        {sp.saved && <Alert tone="green">Configurações salvas.</Alert>}
        <Card>
          <CardHeader title="Barbearia" subtitle="O expediente define a capacidade usada na taxa de ocupação." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Nome"><Input name="name" defaultValue={org.name} required /></Field></div>
            <Field label="Telefone/WhatsApp de contato" hint="Mostrado para o cliente no portal (opcional)">
              <Input name="contactPhone" defaultValue={org.contactPhone ? formatPhone(org.contactPhone) : ""} placeholder="(11) 99999-0000" />
            </Field>
            <Field label="Endereço" hint="Mostrado para o cliente no portal (opcional)">
              <Input name="address" defaultValue={org.address ?? ""} placeholder="Rua Exemplo, 123 — Bairro" />
            </Field>
            <Field label="Abre às (h)"><Input name="openHour" type="number" min={0} max={23} defaultValue={org.openHour} /></Field>
            <Field label="Fecha às (h)"><Input name="closeHour" type="number" min={1} max={24} defaultValue={org.closeHour} /></Field>
            <div className="sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Dias de funcionamento</span>
              <div className="mt-2 flex flex-wrap gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="workDays" value={i} defaultChecked={org.workDays.includes(i)} /> {d}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="WhatsApp" subtitle="Mensagens proativas só saem dentro da janela de envio." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Enviar a partir de (h)"><Input name="sendFromHour" type="number" min={0} max={23} defaultValue={org.sendFromHour} /></Field>
            <Field label="Enviar até (h)"><Input name="sendUntilHour" type="number" min={1} max={24} defaultValue={org.sendUntilHour} /></Field>
            <div className="sm:col-span-2">
              <Field label="Phone number ID (WhatsApp Cloud API)" hint="Encontrado no painel da Meta em WhatsApp → Configuração da API. Liga as respostas dos clientes a esta barbearia.">
                <Input name="whatsappPhoneNumberId" defaultValue={org.whatsappPhoneNumberId ?? ""} inputMode="numeric" />
              </Field>
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <SubmitButton formAction={testWhatsAppAction} variant="secondary" size="sm" pendingText="Testando…">
                Testar conexão
              </SubmitButton>
              {typeof sp.wa_ok === "string" && <span className="text-xs font-medium text-green-700">✓ Conectado: {sp.wa_ok}</span>}
              {typeof sp.wa_error === "string" && <span className="text-xs font-medium text-red-600">{sp.wa_error}</span>}
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Prévia da mensagem de oferta</span>
              <div className="mt-2 max-w-sm rounded-2xl rounded-tl-sm bg-green-100 px-4 py-3 text-sm text-slate-800">
                {preview.body.split("\n").map((line, i) => <p key={i} className={i > 0 ? "mt-2" : ""}>{line || " "}</p>)}
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Grupo de controle"
            subtitle="Uma fatia fixa de clientes que nunca recebe ofertas, para medir a receita incremental real em Relatórios."
          />
          <div className="p-5">
            <Field label="% dos clientes no grupo de controle" hint="0 desliga. Recomendado no piloto: 10%. Máximo 50%.">
              <Input name="holdoutPercent" type="number" min={0} max={50} defaultValue={org.holdoutPercent} className="w-32" />
            </Field>
          </div>
        </Card>
        <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
      </form>

      <Card id="unidades" className="mt-8 max-w-2xl">
        <CardHeader
          title="Unidades"
          subtitle="Mais de uma loja? Cadastre as unidades e associe barbeiros/serviços a cada uma em Barbeiros e Serviços."
        />
        {orgLocations.length === 0 ? (
          <Empty>Nenhuma unidade cadastrada — a barbearia funciona como unidade única.</Empty>
        ) : (
          <Table>
            <thead><tr><Th>Nome</Th><Th>Endereço</Th><Th /></tr></thead>
            <tbody>
              {orgLocations.map((l) => (
                <tr key={l.id}>
                  <Td className="font-medium">{l.name}</Td>
                  <Td className="text-xs text-slate-500">{l.address ?? "—"}</Td>
                  <Td className="text-right">
                    <form action={deleteLocationAction}>
                      <input type="hidden" name="id" value={l.id} />
                      <SubmitButton size="sm" variant="ghost" confirm="Remover esta unidade? Barbeiros e serviços associados voltam a valer pra organização inteira." pendingText="Removendo…">
                        Remover
                      </SubmitButton>
                    </form>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <form action={createLocationAction} className="flex flex-wrap gap-2 border-t border-slate-100 p-5">
          <Input name="name" placeholder="Nome (ex.: Unidade Centro)" className="max-w-xs" />
          <Input name="address" placeholder="Endereço (opcional)" className="max-w-xs" />
          <Button variant="secondary">Adicionar unidade</Button>
        </form>
      </Card>

      <Card id="integracoes" className="mt-8 max-w-2xl">
        <CardHeader
          title="Integrações"
          subtitle="Chaves de API para sincronizar a agenda de outro sistema (Trinks, AppBarber, planilha, Zapier…). Cancelamentos sincronizados viram campanhas."
        />
        {newKey && (
          <div className="p-5 pb-0">
            <Alert tone="green">
              <div className="flex items-center justify-between gap-2">
                <span>Nova chave (copie agora, ela não será mostrada de novo):</span>
                <CopyButton value={newKey} label="Copiar" />
              </div>
              <code className="mt-2 block rounded bg-white p-2 font-mono text-xs break-all">{newKey}</code>
            </Alert>
          </div>
        )}
        {keys.length === 0 ? (
          <Empty>Nenhuma chave ativa.</Empty>
        ) : (
          <Table>
            <thead><tr><Th>Nome</Th><Th>Chave</Th><Th>Último uso</Th><Th /></tr></thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <Td className="font-medium">{k.name}</Td>
                  <Td className="font-mono text-xs">{k.keyPrefix}…</Td>
                  <Td className="text-xs">{k.lastUsedAt ? formatDayLabel(k.lastUsedAt, org.timezone) : "nunca"}</Td>
                  <Td className="text-right">
                    <form action={revokeApiKeyAction}>
                      <input type="hidden" name="id" value={k.id} />
                      <SubmitButton size="sm" variant="ghost" confirm="Revogar esta chave? Integrações que a usam vão parar de funcionar." pendingText="Revogando…">
                        Revogar
                      </SubmitButton>
                    </form>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <form action={createApiKeyAction} className="flex gap-2 border-t border-slate-100 p-5">
          <Input name="name" placeholder="Nome (ex.: Trinks)" className="max-w-xs" />
          <Button variant="secondary">Criar chave</Button>
        </form>
        <details className="border-t border-slate-100 p-5 text-sm">
          <summary className="cursor-pointer font-medium">Como usar a API</summary>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">{`curl -X POST ${appUrl}/api/v1/appointments \\
  -H "Authorization: Bearer vc_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "source": "trinks",
    "external_id": "agendamento-123",
    "starts_at": "2026-09-25T16:00:00-03:00",
    "status": "scheduled",
    "barber": { "external_id": "prof-7", "name": "Lucas" },
    "service": { "name": "Corte", "duration_min": 40, "price_cents": 6000 },
    "customer": { "name": "Pedro", "phone": "11999990000", "opted_in": true }
  }'`}</pre>
          <p className="mt-3 text-slate-600">
            Reenvie o mesmo <code>external_id</code> com <code>&quot;status&quot;: &quot;cancelled&quot;</code> para cancelar: a vaga é oferecida
            automaticamente. Também aceita <code>{`{ "appointments": [...] }`}</code> com até 500 itens (bom para importar histórico).
          </p>
        </details>
      </Card>
    </>
  );
}
