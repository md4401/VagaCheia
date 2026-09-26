import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { Alert, Badge, Card, CardHeader, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { barbers, users } from "@/db/schema";
import { formatPhone } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { addBarberAction, inviteBarberAction, toggleBarberAction, updateBarberAction } from "./actions";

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
      <Card>
        <CardHeader
          title={`${rows.length} barbeiros`}
          action={
            <form action={addBarberAction} className="flex flex-wrap gap-2">
              <Input name="name" placeholder="Nome" required className="w-40" />
              <Input name="phone" placeholder="WhatsApp (opcional)" className="w-44" />
              <SubmitButton pendingText="Adicionando…">Adicionar</SubmitButton>
            </form>
          }
        />
        <Table>
          <thead><tr><Th>Nome</Th><Th>WhatsApp</Th><Th>Acesso ao app</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td colSpan={2} className="border-b border-slate-100 px-5 py-3 text-slate-700">
                  <form action={updateBarberAction} className="flex gap-2">
                    <input type="hidden" name="id" value={b.id} />
                    <Input name="name" defaultValue={b.name} required className="h-8 w-40" />
                    <Input name="phone" defaultValue={b.phone ? formatPhone(b.phone) : ""} placeholder="(11) 99999-0000" className="h-8 w-40" />
                    <SubmitButton size="sm" variant="ghost" pendingText="Salvando…">Salvar</SubmitButton>
                  </form>
                </td>
                <Td>
                  {loginByBarber.has(b.id) ? (
                    <span className="text-xs text-slate-600">{loginByBarber.get(b.id)}</span>
                  ) : (
                    <form action={inviteBarberAction} className="flex gap-2">
                      <input type="hidden" name="id" value={b.id} />
                      <Input name="email" type="email" placeholder="e-mail" className="h-8 w-44" required />
                      <SubmitButton size="sm" variant="secondary" pendingText="Convidando…">Convidar</SubmitButton>
                    </form>
                  )}
                </Td>
                <Td>{b.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                <Td className="text-right">
                  <form action={toggleBarberAction}>
                    <input type="hidden" name="id" value={b.id} />
                    <SubmitButton
                      size="sm"
                      variant="ghost"
                      confirm={b.active ? "Desativar este barbeiro? Ele deixa de aparecer na agenda." : undefined}
                    >
                      {b.active ? "Desativar" : "Ativar"}
                    </SubmitButton>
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
