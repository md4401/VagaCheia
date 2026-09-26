export function formatMoney(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: cents % 100 ? 2 : 0 })
    .format(cents / 100)
    .replace(/ /g, " ");
}

/** Normaliza telefone brasileiro para E.164 sem "+". Retorna null se inválido. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (!/^55\d{10,11}$/.test(digits)) return null;
  return digits;
}

export function formatPhone(e164: string) {
  const m = e164.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Evita erro 500 do Postgres com ids malformados vindos da URL. */
export function isUuid(value: string) {
  return UUID_RE.test(value);
}
