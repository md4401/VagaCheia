import { and, asc, eq, gt } from "drizzle-orm";
import { PushSubscribeButton } from "@/components/push-subscribe-button";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Badge, Card, CardHeader, Empty, Field, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { formatLongDate } from "@/lib/time";
import { getCurrentSessionId, requireUser } from "@/modules/auth/session";
import { changePasswordAction, revokeOtherSessionsAction, revokeSessionAction, updateProfileAction } from "./actions";

export default async function AccountPage({ searchParams }: PageProps<"/app/account">) {
  const { user, org } = await requireUser();
  const sp = await searchParams;
  const [currentSessionId, activeSessions] = await Promise.all([
    getCurrentSessionId(),
    db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, new Date())))
      .orderBy(asc(sessions.createdAt)),
  ]);
  return (
    <>
      <PageHeader title="Minha conta" description={`${user.name} · ${user.email}`} />
      <div className="max-w-md space-y-6">
        <Card>
          <CardHeader title="Perfil" />
          <form action={updateProfileAction} className="space-y-4 p-5">
            {sp.profileSaved && <Alert tone="green">Perfil atualizado.</Alert>}
            <div className="flex items-center gap-3">
              {user.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.photoUrl} alt="" className="size-12 rounded-full object-cover" />
              ) : (
                <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-lg font-medium text-slate-500">
                  {user.name.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="flex-1"><Field label="Foto (URL)" hint="Cole o link de uma imagem"><Input name="photoUrl" type="url" defaultValue={user.photoUrl ?? ""} placeholder="https://…" /></Field></div>
            </div>
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" name="weeklyEmailEnabled" defaultChecked={user.weeklyEmailEnabled} className="mt-0.5" />
              Receber o resumo semanal por e-mail
            </label>
            {user.role === "owner" && (
              <label className="flex items-start gap-2 text-sm text-slate-600">
                <input type="checkbox" name="dailySummaryEnabled" defaultChecked={user.dailySummaryEnabled} className="mt-0.5" />
                Receber o fechamento do dia por e-mail (depois do horário de fechamento)
              </label>
            )}
            <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar</SubmitButton>
            {process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && (
              <div className="border-t border-slate-100 pt-4">
                <PushSubscribeButton vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY} />
                <p className="mt-2 text-xs text-slate-500">Avisa quando uma vaga que era sua for preenchida — funciona mesmo com a aba fechada.</p>
              </div>
            )}
          </form>
        </Card>

        <Card>
          <CardHeader title="Trocar senha" />
          <form action={changePasswordAction} className="space-y-4 p-5">
            {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
            {sp.saved && <Alert tone="green">Senha alterada.</Alert>}
            <Field label="Senha atual"><Input name="current" type="password" required autoComplete="current-password" /></Field>
            <Field label="Nova senha" hint="Mínimo de 8 caracteres"><Input name="next" type="password" required minLength={8} autoComplete="new-password" /></Field>
            <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
          </form>
        </Card>

        <Card>
          <CardHeader
            title="Sessões ativas"
            subtitle="Aparelhos onde sua conta está com login aberto"
            action={
              activeSessions.length > 1 ? (
                <form action={revokeOtherSessionsAction}>
                  <SubmitButton size="sm" variant="ghost" confirm="Encerrar todas as outras sessões?" pendingText="Encerrando…">
                    Encerrar as outras
                  </SubmitButton>
                </form>
              ) : undefined
            }
          />
          {sp.sessionRevoked && <div className="px-5 pt-4"><Alert tone="green">Sessão encerrada.</Alert></div>}
          {activeSessions.length === 0 ? (
            <Empty>Nenhuma sessão ativa.</Empty>
          ) : (
            <Table>
              <thead><tr><Th>Aberta em</Th><Th>Expira em</Th><Th /></tr></thead>
              <tbody>
                {activeSessions.map((s) => (
                  <tr key={s.id}>
                    <Td className="text-xs">
                      {formatLongDate(s.createdAt, org.timezone)}
                      {s.id === currentSessionId && <span className="ml-1.5"><Badge tone="green">Este aparelho</Badge></span>}
                    </Td>
                    <Td className="text-xs">{formatLongDate(s.expiresAt, org.timezone)}</Td>
                    <Td>
                      {s.id !== currentSessionId && (
                        <form action={revokeSessionAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <SubmitButton size="sm" variant="ghost" confirm="Encerrar esta sessão?" pendingText="Encerrando…">
                            Encerrar
                          </SubmitButton>
                        </form>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
