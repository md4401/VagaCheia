import { Alert, Button, Card, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { requireUser } from "@/modules/auth/session";
import { saveSettingsAction } from "./actions";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function SettingsPage({ searchParams }: PageProps<"/app/settings">) {
  const { org } = await requireUser();
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Configurações" />
      <form action={saveSettingsAction} className="max-w-2xl space-y-6">
        {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
        {sp.saved && <Alert tone="green">Configurações salvas.</Alert>}
        <Card>
          <CardHeader title="Barbearia" subtitle="O expediente define a capacidade usada na taxa de ocupação." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Nome"><Input name="name" defaultValue={org.name} required /></Field></div>
            <Field label="Abre às (h)"><Input name="openHour" type="number" min={0} max={23} defaultValue={org.openHour} /></Field>
            <Field label="Fecha às (h)"><Input name="closeHour" type="number" min={1} max={24} defaultValue={org.closeHour} /></Field>
            <div className="sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Dias de funcionamento</span>
              <div className="mt-2 flex flex-wrap gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="workDays" value={i} defaultChecked={org.workDays.includes(i)} /> {d}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="WhatsApp" subtitle="Mensagens proativas só saem dentro da janela de envio." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Enviar a partir de (h)"><Input name="sendFromHour" type="number" min={0} max={23} defaultValue={org.sendFromHour} /></Field>
            <Field label="Enviar até (h)"><Input name="sendUntilHour" type="number" min={1} max={24} defaultValue={org.sendUntilHour} /></Field>
            <div className="sm:col-span-2">
              <Field label="Phone number ID (WhatsApp Cloud API)" hint="Encontrado no painel da Meta em WhatsApp → Configuração da API. Liga as respostas dos clientes a esta barbearia.">
                <Input name="whatsappPhoneNumberId" defaultValue={org.whatsappPhoneNumberId ?? ""} inputMode="numeric" />
              </Field>
            </div>
          </div>
        </Card>
        <Button>Salvar</Button>
      </form>
    </>
  );
}
