import { Badge, type BadgeTone } from "./ui";

const campaign: Record<string, [string, BadgeTone]> = {
  running: ["Em andamento", "blue"],
  filled: ["Preenchida", "green"],
  exhausted: ["Sem candidatos", "amber"],
  expired: ["Expirada", "slate"],
  cancelled: ["Cancelada", "slate"],
};
const offer: Record<string, [string, BadgeTone]> = {
  sent: ["Enviada", "slate"],
  clicked: ["Abriu", "blue"],
  accepted: ["Reservou", "green"],
  lost: ["Chegou tarde", "amber"],
  declined: ["Recusou", "slate"],
  expired: ["Encerrada", "slate"],
  failed: ["Falha no envio", "red"],
};
const appointment: Record<string, [string, BadgeTone]> = {
  scheduled: ["Agendado", "slate"],
  confirmed: ["Confirmado", "blue"],
  completed: ["Concluído", "green"],
  cancelled: ["Cancelado", "red"],
  no_show: ["Não veio", "amber"],
};

function make(map: Record<string, [string, BadgeTone]>) {
  return function StatusBadge({ status }: { status: string }) {
    const [label, tone] = map[status] ?? [status, "slate"];
    return <Badge tone={tone}>{label}</Badge>;
  };
}

export const CampaignStatus = make(campaign);
export const OfferStatus = make(offer);
export const AppointmentStatus = make(appointment);

export function RecoveryKindBadge({ kind }: { kind: string | null }) {
  if (kind === "reactivation") return <Badge tone="green">Receita nova</Badge>;
  if (kind === "advance") return <Badge tone="slate">Antecipado</Badge>;
  return null;
}
