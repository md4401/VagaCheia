import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { requireUser } from "@/modules/auth/session";
import { changePasswordAction, updateProfileAction } from "./actions";

export default async function AccountPage({ searchParams }: PageProps<"/app/account">) {
  const { user } = await requireUser();
  const sp = await searchParams;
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
            <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar</SubmitButton>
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
      </div>
    </>
  );
}
