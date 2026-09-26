import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input } from "@/components/ui";
import { requestPasswordReset } from "../actions";

export default async function ForgotPage({ searchParams }: PageProps<"/forgot">) {
  const { sent, error } = await searchParams;
  return (
    <Card className="p-6">
      <h1 className="mb-1 text-xl font-semibold">Esqueci minha senha</h1>
      <p className="mb-6 text-sm text-slate-500">Enviamos um link para você criar uma nova senha.</p>
      {sent ? (
        <Alert tone="green">Se existir uma conta com esse e-mail, o link chega em alguns minutos. Confira também o spam.</Alert>
      ) : (
        <form action={requestPasswordReset} className="space-y-4">
          {typeof error === "string" && <Alert>{error}</Alert>}
          <Field label="E-mail">
            <Input name="email" type="email" required autoComplete="email" />
          </Field>
          <SubmitButton className="w-full" pendingText="Enviando…">Enviar link</SubmitButton>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-slate-500">
        <Link href="/login" className="font-medium text-slate-900 underline">Voltar para o login</Link>
      </p>
    </Card>
  );
}
