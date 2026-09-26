import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { requireUser } from "@/modules/auth/session";
import { changePasswordAction } from "./actions";

export default async function AccountPage({ searchParams }: PageProps<"/app/account">) {
  const { user } = await requireUser();
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Minha conta" description={`${user.name} · ${user.email}`} />
      <Card className="max-w-md">
        <CardHeader title="Trocar senha" />
        <form action={changePasswordAction} className="space-y-4 p-5">
          {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
          {sp.saved && <Alert tone="green">Senha alterada.</Alert>}
          <Field label="Senha atual"><Input name="current" type="password" required autoComplete="current-password" /></Field>
          <Field label="Nova senha" hint="Mínimo de 8 caracteres"><Input name="next" type="password" required minLength={8} autoComplete="new-password" /></Field>
          <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
        </form>
      </Card>
    </>
  );
}
