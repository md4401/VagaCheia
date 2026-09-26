// "Modo sem agenda": o barbeiro avisa a vaga pelo WhatsApp em linguagem natural.
//   "vagou 16h"  ·  "livre amanhã 10:30 barba"  ·  "abriu hoje às 9h30 corte + barba"

export type SlotCommand = { dayOffset: number; hour: number; minute: number; serviceId: string | null };

const TRIGGER = /\b(vag(ou|a)|livre|abriu|abri|cancelou|desmarcou)\b/;

export function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function parseSlotCommand(text: string, services: { id: string; name: string }[]): SlotCommand | null {
  const t = normalize(text);
  if (!TRIGGER.test(t)) return null;
  // Aceita "16h", "16:30", "16h30", "as 9", "9 horas"; ignora números colados a letras/preço.
  const m = t.match(/(?:^|[^\d:,.$])(\d{1,2})(?:\s*(?:h|:|horas?)\s*(\d{2})?|(?=\s*$)|(?=\s+(?!\d)))/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  if (hour > 23 || minute > 59) return null;
  const dayOffset = /\bdepois de amanha\b/.test(t) ? 2 : /\bamanha\b/.test(t) ? 1 : 0;
  // Serviço: o nome mais longo contido na mensagem ("corte + barba" antes de "corte").
  const service = [...services]
    .sort((a, b) => b.name.length - a.name.length)
    .find((s) => t.includes(normalize(s.name)));
  return { dayOffset, hour, minute, serviceId: service?.id ?? null };
}
