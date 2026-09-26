import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input } from "@/components/ui";
import { db } from "@/db";
import { findValidResetToken } from "@/modules/auth/password-reset";
import { resetPasswordAction } from "../../actions";

export const metadata = { robots: { index: false } };

export default async function ResetPage({ params, searchParams }: PageProps<"/reset/[token]">) {
  const { token } = await params;
  const { error } = await searchParams;
  const valid = await findValidResetToken(db, token);
  return (
    <Card className="p-6">
      <h1 className="mb-6 text-xl font-semibold">Criar nova senha</h1>
      {!valid ? (
        <>
          <Alert>Este link é inválido ou expirou.</Alert>
          <p className="mt-6 text-center text-sm">
            <Link href="/forgot" className="font-medium text-slate-900 underline">Pedir um novo link</Link>
          </p>
        </>
      ) : (
        <form action={resetPasswordAction} className="space-y-4">
          {typeof error === "string" && <Alert>{error}</Alert>}
          <input type="hidden" name="token" value={token} />
          <p className="text-sm text-slate-500">Conta: {valid.user.email}</p>
          <Field label="Nova senha" hint="Mínimo de 8 caracteres">
            <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <Field label="Repita a nova senha">
            <Input name="confirm" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <SubmitButton className="w-full" pendingText="Salvando…">Salvar e entrar</SubmitButton>
        </form>
      )}
    </Card>
  );
}
