import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input } from "@/components/ui";
import { signup } from "../actions";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const { error } = await searchParams;
  return (
    <Card className="p-6">
      <h1 className="mb-1 text-xl font-semibold">Cadastre sua barbearia</h1>
      <p className="mb-6 text-sm text-slate-500">30 dias grátis. Sem cartão.</p>
      <form action={signup} className="space-y-4">
        {typeof error === "string" && <Alert>{error}</Alert>}
        <Field label="Nome da barbearia">
          <Input name="shopName" required placeholder="Barbearia Alfa" />
        </Field>
        <Field label="Seu nome">
          <Input name="name" required />
        </Field>
        <Field label="E-mail">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Senha" hint="Mínimo de 8 caracteres">
          <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <SubmitButton className="w-full" pendingText="Criando…">Criar conta</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Já tem conta?{" "}
        <Link href="/login" className="font-medium text-slate-900 underline">
          Entrar
        </Link>
      </p>
    </Card>
  );
}
