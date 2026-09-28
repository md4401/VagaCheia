// Textos enviados aos clientes. Mantidos juntos para revisar tom e para
// espelhar os templates cadastrados na Meta (ver README).
import { formatMoney, firstName } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import type { MessageButton } from "@/db/schema";
import type { OutboundMessage } from "./provider";

export const BUTTON = {
  book: (token: string) => `book:${token}`,
  pass: (token: string) => `pass:${token}`,
  confirm: (appointmentId: string) => `confirm:${appointmentId}`,
  cancel: (appointmentId: string) => `cancel:${appointmentId}`,
  waitlist: (token: string) => `waitlist:${token}`,
};

export const OPT_OUT_WORDS = ["parar", "sair", "stop", "cancelar mensagens"];
export const OPT_IN_WORDS = ["voltar", "quero receber"];

type SlotInfo = {
  customerName: string;
  barberName: string;
  serviceName: string;
  priceCents: number;
  startsAt: Date;
  timezone: string;
  shopName: string;
};

function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function offerMessage(to: string, info: SlotInfo & { token: string }, now = new Date()): OutboundMessage {
  const day = formatDayLabel(info.startsAt, info.timezone, now);
  const time = formatTime(info.startsAt, info.timezone);
  const name = firstName(info.customerName);
  const barber = firstName(info.barberName);
  const service = `${info.serviceName} (${formatMoney(info.priceCents)})`;
  const buttons: MessageButton[] = [
    { id: BUTTON.book(info.token), title: `Reservar ${time}` },
    { id: BUTTON.pass(info.token), title: "Agora não" },
  ];
  return {
    to,
    body:
      `Oi, ${name}! Abriu um horário ${day} às ${time} com o ${barber} na ${info.shopName}: ${service}. ` +
      `Quer aproveitar?\n\nToque em "Reservar" ou use o link: ${appUrl()}/r/${info.token}\n\n` +
      `Para não receber mais avisos de vaga, responda PARAR.`,
    buttons,
    template: {
      name: process.env.WHATSAPP_TEMPLATE_OFFER ?? "vaga_disponivel",
      params: [name, day, time, barber, service],
    },
  };
}

export function bookingConfirmedMessage(to: string, info: SlotInfo & { portalLink?: string }): OutboundMessage {
  const day = formatDayLabel(info.startsAt, info.timezone);
  return {
    to,
    body:
      `Horário confirmado! ✅\n\n${day[0].toUpperCase()}${day.slice(1)} • ${formatTime(info.startsAt, info.timezone)}\n` +
      `${firstName(info.barberName)} — ${info.serviceName}\n${formatMoney(info.priceCents)}\n\n` +
      `Qualquer alteração é só avisar por aqui.` +
      (info.portalLink ? `\n\nVer meus horários: ${info.portalLink}` : ""),
    buttons: [],
  };
}

export function slotTakenMessage(to: string, info: { customerName: string; barberName: string; token: string }): OutboundMessage {
  return {
    to,
    body:
      `Poxa, ${firstName(info.customerName)}, esse horário acabou de ser preenchido. ` +
      `Quer que eu te avise primeiro quando abrir outra vaga com o ${firstName(info.barberName)} nos próximos dias?`,
    buttons: [{ id: BUTTON.waitlist(info.token), title: "Sim, me avise" }],
  };
}

export function waitlistJoinedMessage(to: string): OutboundMessage {
  return { to, body: "Combinado! Você tem prioridade na próxima vaga. 👊", buttons: [] };
}

/** Cliente sumido, sem vaga específica: convite manual para voltar a marcar horário. */
export function reactivationMessage(to: string, info: { customerName: string; shopName: string; portalLink: string }): OutboundMessage {
  return {
    to,
    body:
      `Oi, ${firstName(info.customerName)}! Faz um tempo que você não passa aqui na ${info.shopName} — ` +
      `sentimos sua falta. Se quiser marcar um horário ou ficar de prioridade pra próxima vaga, é só entrar aqui: ${info.portalLink}`,
    buttons: [],
  };
}

/** Enviada depois que o atendimento é marcado como concluído. Resposta livre: "1" a "5". */
export function reviewRequestMessage(to: string, info: { customerName: string; barberName: string }): OutboundMessage {
  return {
    to,
    body:
      `Oi, ${firstName(info.customerName)}! Como foi seu atendimento com ${firstName(info.barberName)} hoje? ` +
      `Responde com uma nota de 1 a 5 (1 = ruim, 5 = ótimo).`,
    buttons: [],
  };
}

export function reviewThanksMessage(to: string, rating: number): OutboundMessage {
  return {
    to,
    body: rating >= 4 ? "Que bom! Obrigado pela nota 🙏" : "Obrigado pelo retorno — vamos usar isso para melhorar.",
    buttons: [],
  };
}

export function passAckMessage(to: string): OutboundMessage {
  return { to, body: "Sem problemas! Fica para a próxima. 👍", buttons: [] };
}

export function confirmationRequestMessage(
  to: string,
  info: SlotInfo & { appointmentId: string; portalLink?: string },
): OutboundMessage {
  const time = formatTime(info.startsAt, info.timezone);
  const day = formatDayLabel(info.startsAt, info.timezone);
  return {
    to,
    body:
      `Oi, ${firstName(info.customerName)}! Lembrete: seu horário é ${day} às ${time} com o ${firstName(info.barberName)} ` +
      `(${info.serviceName}). Você confirma?` +
      (info.portalLink ? `\n\nSeus horários: ${info.portalLink}` : ""),
    buttons: [
      { id: BUTTON.confirm(info.appointmentId), title: "Confirmo" },
      { id: BUTTON.cancel(info.appointmentId), title: "Não vou conseguir" },
    ],
    template: {
      name: process.env.WHATSAPP_TEMPLATE_CONFIRMATION ?? "confirmar_horario",
      params: [firstName(info.customerName), day, time, firstName(info.barberName)],
    },
  };
}

export function confirmedAckMessage(to: string): OutboundMessage {
  return { to, body: "Confirmado! Te esperamos. 💈", buttons: [] };
}

export function cancelledAckMessage(to: string): OutboundMessage {
  return { to, body: "Tudo bem, cancelamos seu horário. Obrigado por avisar! 🙏", buttons: [] };
}

export function optOutAckMessage(to: string): OutboundMessage {
  return { to, body: "Pronto, você não vai mais receber avisos de vagas. Para voltar, responda VOLTAR.", buttons: [] };
}

export function optInAckMessage(to: string): OutboundMessage {
  return { to, body: "Oba! Você voltará a receber avisos de vagas.", buttons: [] };
}

export function barberSlotOpenedMessage(to: string, info: { day: string; time: string; serviceName: string }): OutboundMessage {
  return {
    to,
    body: `Beleza! Abri a vaga ${info.day} às ${info.time} (${info.serviceName}) e já estou chamando os clientes. Te aviso quando alguém reservar. 💈`,
    buttons: [],
  };
}

export function barberCommandErrorMessage(to: string, reason: string): OutboundMessage {
  return {
    to,
    body: `Não consegui abrir essa vaga: ${reason}\n\nExemplos: "vagou 16h", "livre amanhã 10h30 barba".`,
    buttons: [],
  };
}

export function barberSlotFilledMessage(to: string, info: { customerName: string; time: string; day: string; serviceName: string }): OutboundMessage {
  return {
    to,
    body: `Horário recuperado! ✅ ${firstName(info.customerName)} reservou ${info.day} às ${info.time} (${info.serviceName}).`,
    buttons: [],
    // O barbeiro pode não ter conversado nas últimas 24h: precisa de template.
    template: {
      name: process.env.WHATSAPP_TEMPLATE_BARBER_FILLED ?? "vaga_recuperada",
      params: [firstName(info.customerName), info.day, info.time, info.serviceName],
    },
  };
}
