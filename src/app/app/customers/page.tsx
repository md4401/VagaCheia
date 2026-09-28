import { sql } from "drizzle-orm";
import Link from "next/link";
import { Alert, Badge, Card, CardHeader, Field, Input, PageHeader, Table, Td, Textarea, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { formatPhone } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { classifyRecovery, DEFAULT_INTERVAL_DAYS } from "@/modules/ranking/score";
import { addCustomerAction, importCustomersAction, importHistoryAction, toggleOptInAction } from "./actions";

type Row = {
  id: string;
  name: string;
  phone: string;
  opted_in: boolean;
  opted_out_at: Date | null;
  birthday: string | null;
  visits: number;
  last_visit: Date | null;
  median_gap: number | null;
  offers: number;
  accepted: number;
};

const SORTS: Record<string, ReturnType<typeof sql>> = {
  name: sql`c.name ASC`,
  visits: sql`visits DESC NULLS LAST`,
  last_visit: sql`last_visit DESC NULLS LAST`,
  median_gap: sql`median_gap ASC NULLS LAST`,
};

const FILTERS = [
  { key: "", label: "Todos" },
  { key: "sumidos", label: "Sumidos" },
  { key: "sem-optin", label: "Sem opt-in" },
  { key: "aniversariantes", label: "Aniversariantes do mês" },
] as const;

export default async function CustomersPage({ searchParams }: PageProps<"/app/customers">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const like = `%${q}%`;
  const filter = typeof sp.filter === "string" ? sp.filter : "";
  const sort = typeof sp.sort === "string" && sp.sort in SORTS ? sp.sort : "name";
  const allRows = (await db.execute(sql`
    WITH visits AS (
      SELECT customer_id, starts_at,
             extract(epoch FROM starts_at - lag(starts_at) OVER (PARTITION BY customer_id ORDER BY starts_at)) / 86400 AS gap
      FROM appointments
      WHERE organization_id = ${org.id} AND status = 'completed' AND customer_id IS NOT NULL
    )
    SELECT c.id, c.name, c.phone, c.opted_in, c.opted_out_at, c.birthday,
           (SELECT count(*) FROM visits v WHERE v.customer_id = c.id)::int AS visits,
           (SELECT max(starts_at) FROM visits v WHERE v.customer_id = c.id) AS last_visit,
           (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) FROM visits v WHERE v.customer_id = c.id AND gap IS NOT NULL) AS median_gap,
           (SELECT count(*) FROM offers o WHERE o.customer_id = c.id)::int AS offers,
           (SELECT count(*) FROM offers o WHERE o.customer_id = c.id AND o.status = 'accepted')::int AS accepted
    FROM customers c
    WHERE c.organization_id = ${org.id} AND c.deleted_at IS NULL
      AND (${q} = '' OR c.name ILIKE ${like} OR c.phone LIKE ${like})
      AND (${filter} <> 'sem-optin' OR NOT c.opted_in)
      AND (${filter} <> 'aniversariantes' OR extract(month FROM c.birthday) = extract(month FROM now()))
    ORDER BY ${SORTS[sort]}
    LIMIT 200`)) as unknown as Row[];

  const now = new Date().getTime();
  // "Sumidos" depende do padrão de visitas do cliente (calculado em JS); aplicado após o limite de 200.
  const rows =
    filter === "sumidos"
      ? allRows.filter((c) => {
          const daysSince = c.last_visit ? (now - new Date(c.last_visit).getTime()) / 86_400_000 : null;
          return c.visits > 0 && classifyRecovery({ visits: c.visits, avgIntervalDays: c.median_gap, daysSinceLast: daysSince }) === "reactivation";
        })
      : allRows;

  const [{ total, optedIn }] = (await db.execute(sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE opted_in)::int AS "optedIn"
    FROM customers WHERE organization_id = ${org.id} AND deleted_at IS NULL`)) as unknown as { total: number; optedIn: number }[];

  const qs = (overrides: Record<string, string>) => {
    const params = new URLSearchParams({ ...(q && { q }), ...(filter && { filter }), ...(sort !== "name" && { sort }) });
    for (const [k, v] of Object.entries(overrides)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    const str = params.toString();
    return str ? `?${str}` : "";
  };
  const sortLink = (key: string, label: string) => (
    <Link href={`/app/customers${qs({ sort: key })}`} className={sort === key ? "font-semibold text-slate-900" : "hover:text-slate-700"}>
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Clientes"
        description={`${total} clientes · ${optedIn} aceitam receber avisos de vaga`}
        action={
          <Link href="/app/customers/export" className="text-sm font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">
            Exportar CSV
          </Link>
        }
      />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {typeof sp.deleted === "string" && (
        <div className="mb-4"><Alert tone="green">Dados pessoais do cliente removidos.</Alert></div>
      )}
      {typeof sp.imported === "string" && (
        <div className="mb-4">
          <Alert tone="green">
            {sp.imported} clientes importados/atualizados{sp.invalid !== "0" ? ` · ${sp.invalid} linhas ignoradas` : ""}.
          </Alert>
        </div>
      )}

      {typeof sp.history === "string" && (
        <div className="mb-4">
          <Alert tone={sp.hskipped === "0" ? "green" : "red"}>
            {sp.history} atendimentos importados{sp.hskipped !== "0" ? ` · ${sp.hskipped} ignorados` : ""}.
            {typeof sp.herrors === "string" && <span className="mt-1 block text-xs">{sp.herrors}</span>}
          </Alert>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Base de clientes"
            action={
              <form className="w-full sm:w-56">
                <Input name="q" defaultValue={q} placeholder="Buscar nome ou telefone" />
              </form>
            }
          />
          <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/app/customers${qs({ filter: f.key })}`}
                className={`rounded-full px-3 py-1 text-xs font-medium ${filter === f.key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {f.label}
              </Link>
            ))}
          </div>
          <Table>
            <thead>
              <tr>
                <Th>{sortLink("name", "Cliente")}</Th>
                <Th>{sortLink("visits", "Visitas")}</Th>
                <Th>{sortLink("last_visit", "Última visita")}</Th>
                <Th>{sortLink("median_gap", "Ciclo")}</Th>
                <Th>Ofertas</Th>
                <Th>Avisos</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const daysSince = c.last_visit ? (now - new Date(c.last_visit).getTime()) / 86_400_000 : null;
                const kind = classifyRecovery({ visits: c.visits, avgIntervalDays: c.median_gap, daysSinceLast: daysSince });
                const cycleRatio = c.visits > 0 && daysSince !== null ? daysSince / (c.median_gap ?? DEFAULT_INTERVAL_DAYS) : null;
                const almostLapsed = c.visits > 0 && kind !== "reactivation" && cycleRatio !== null && cycleRatio >= 1;
                return (
                  <tr key={c.id}>
                    <Td>
                      <Link href={`/app/customers/${c.id}`} className="font-medium text-slate-900 underline-offset-2 hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {formatPhone(c.phone)}
                        {filter === "aniversariantes" && c.birthday && ` · 🎂 ${c.birthday.slice(8, 10)}/${c.birthday.slice(5, 7)}`}
                      </p>
                    </Td>
                    <Td className="tabular">{c.visits}</Td>
                    <Td className="tabular text-xs">
                      {daysSince === null ? "—" : `há ${Math.round(daysSince)} dias`}
                      {c.visits > 0 && kind === "reactivation" && <span className="ml-1.5"><Badge tone="amber">Sumido</Badge></span>}
                      {almostLapsed && (
                        <span className="ml-1.5" title="Já passou do ciclo habitual — deve estar pronto para um novo corte em breve">
                          <Badge tone="slate">Quase sumido</Badge>
                        </span>
                      )}
                    </Td>
                    <Td className="tabular text-xs">{c.median_gap ? `${Math.round(c.median_gap)} dias` : "—"}</Td>
                    <Td className="tabular text-xs">{c.offers ? `${c.accepted}/${c.offers} aceitas` : "—"}</Td>
                    <Td>
                      <form action={toggleOptInAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="value" value={c.opted_in ? "off" : "on"} />
                        <button
                          title="Alternar consentimento"
                          aria-label={c.opted_in ? "Consentimento: aceita — clicar para remover" : "Consentimento: sem opt-in — clicar para conceder"}
                        >
                          {c.opted_in ? <Badge tone="green">Aceita</Badge> : <Badge tone={c.opted_out_at ? "red" : "slate"}>{c.opted_out_at ? "Pediu p/ sair" : "Sem opt-in"}</Badge>}
                        </button>
                      </form>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Adicionar cliente" />
            <form action={addCustomerAction} className="space-y-3 p-5">
              <Field label="Nome"><Input name="name" required /></Field>
              <Field label="WhatsApp"><Input name="phone" required placeholder="(11) 99999-0000" /></Field>
              <label className="flex items-start gap-2 text-xs text-slate-600">
                <input type="checkbox" name="optedIn" defaultChecked className="mt-0.5" />
                O cliente autorizou receber avisos de vagas pelo WhatsApp.
              </label>
              <SubmitButton pendingText="Adicionando…">Adicionar</SubmitButton>
            </form>
          </Card>
          <Card>
            <CardHeader title="Importar lista" subtitle="Cole da planilha ou do CSV da sua agenda atual: nome e telefone por linha" />
            <form action={importCustomersAction} className="space-y-3 p-5">
              <Textarea name="list" required rows={6} placeholder={"Pedro Alves, (11) 99999-0001\nGabriel Souza; 11 98888-0002"} />
              <label className="flex items-start gap-2 text-xs text-slate-600">
                <input type="checkbox" name="optedIn" className="mt-0.5" />
                Esses clientes autorizaram receber avisos de vagas (LGPD). Sem isso, eles entram sem opt-in.
              </label>
              <SubmitButton variant="secondary" pendingText="Importando…">Importar</SubmitButton>
            </form>
          </Card>
          <Card>
            <CardHeader
              title="Importar histórico de atendimentos"
              subtitle="Com o histórico, o ranking já sabe o ciclo e o barbeiro preferido de cada cliente desde o primeiro dia."
            />
            <form action={importHistoryAction} className="space-y-3 p-5">
              <Textarea
                name="history"
                required
                rows={6}
                placeholder={"data;hora;cliente;telefone;barbeiro;serviço\n01/08/2026;16:00;Pedro Alves;(11) 99999-0001;Lucas;Corte"}
              />
              <p className="text-xs text-slate-500">Barbeiros novos são criados; serviços precisam existir. Reimportar não duplica.</p>
              <SubmitButton variant="secondary" pendingText="Importando…">Importar histórico</SubmitButton>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
