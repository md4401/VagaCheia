import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Card } from "@/components/ui";
import { confirmEmailAction } from "../../actions";

export const metadata = { robots: { index: false } };

export default async function VerifyEmailPage({ params }: PageProps<"/verify/[token]">) {
  const { token } = await params;
  return (
    <Card className="p-6">
      <h1 className="mb-2 text-xl font-semibold">Confirmar e-mail</h1>
      <p className="mb-6 text-sm text-slate-500">Confirma que este é o e-mail certo pra receber avisos importantes da sua conta.</p>
      <form action={confirmEmailAction}>
        <input type="hidden" name="token" value={token} />
        <SubmitButton className="w-full" pendingText="Confirmando…">Confirmar e-mail</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-medium text-slate-900 underline">Voltar para o login</Link>
      </p>
    </Card>
  );
}
