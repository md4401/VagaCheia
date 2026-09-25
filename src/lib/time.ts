// Helpers de fuso horário sem dependências. Tudo é armazenado em UTC
// (timestamptz) e convertido para o fuso da barbearia só na borda.

export type ZonedParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = domingo
};

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string) {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatterCache.set(tz, f);
  }
  return f;
}

export function zonedParts(date: Date, tz: string): ZonedParts {
  const map: Record<string, string> = {};
  for (const p of partsFormatter(tz).formatToParts(date)) map[p.type] = p.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday: WEEKDAYS[map.weekday],
  };
}

function offsetMs(date: Date, tz: string) {
  const p = zonedParts(date, tz);
  const seconds = date.getUTCSeconds();
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, seconds);
  return asUtc - (date.getTime() - date.getUTCMilliseconds());
}

/** Converte um horário "de parede" no fuso `tz` para o instante UTC. */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, tz: string) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = new Date(guess - offsetMs(new Date(guess), tz));
  // Segunda passada corrige transições de horário de verão.
  return new Date(guess - offsetMs(first, tz));
}

/** "2026-09-25" → partes; inválido → null. */
export function parseDateKey(key: string | undefined | null) {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

export function dateKey(date: Date, tz: string) {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Início e fim (exclusivo) do dia local que contém `date`. */
export function dayRange(date: Date, tz: string) {
  const p = zonedParts(date, tz);
  const start = zonedTime(p.year, p.month, p.day, 0, 0, tz);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const end = zonedTime(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, tz);
  return { start, end };
}

export function monthRange(date: Date, tz: string) {
  const p = zonedParts(date, tz);
  const start = zonedTime(p.year, p.month, 1, 0, 0, tz);
  const next = new Date(Date.UTC(p.year, p.month, 1));
  const end = zonedTime(next.getUTCFullYear(), next.getUTCMonth() + 1, 1, 0, 0, tz);
  return { start, end };
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

export const DAY_MS = 86_400_000;

export function formatTime(date: Date, tz: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(date);
}

/** "hoje", "amanhã" ou "sexta, 27/09". */
export function formatDayLabel(date: Date, tz: string, now = new Date()) {
  const key = dateKey(date, tz);
  if (key === dateKey(now, tz)) return "hoje";
  if (key === dateKey(new Date(now.getTime() + DAY_MS), tz)) return "amanhã";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long", day: "2-digit", month: "2-digit" }).format(
    date,
  );
}

export function formatLongDate(date: Date, tz: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(date);
}
