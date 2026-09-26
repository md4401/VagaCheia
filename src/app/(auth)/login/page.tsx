import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input } from "@/components/ui";
import { login } from "../actions";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <Card className="p-6">
      <h1 className="mb-1 text-xl font-semibold">Entrar</h1>
      <p className="mb-6 text-sm text-slate-500">Acompanhe os horários recuperados da sua barbearia.</p>
      <form action={login} className="space-y-4">
        {typeof error === "string" && <Alert>{error}</Alert>}
        <Field label="E-mail">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Senha">
          <Input name="password" type="password" required autoComplete="current-password" />
        </Field>
        <p className="-mt-2 text-right text-xs">
          <Link href="/forgot" className="text-slate-500 hover:text-slate-900 hover:underline">Esqueci minha senha</Link>
        </p>
        <SubmitButton className="w-full" pendingText="Entrando…">Entrar</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Ainda não tem conta?{" "}
        <Link href="/signup" className="font-medium text-slate-900 underline">
          Cadastre sua barbearia
        </Link>
      </p>
    </Card>
  );
}
