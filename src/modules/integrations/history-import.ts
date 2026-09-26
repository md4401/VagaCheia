// Importa histórico de atendimentos colado de planilha, para o ranking já
// nascer com dados (ciclo de cada cliente, barbeiro preferido...).
// Formato por linha: data; hora; cliente; telefone; barbeiro; serviço
import { createHash } from "node:crypto";
import type { Db } from "@/db";
import { zonedTime } from "@/lib/time";
import { syncAppointment } from "./sync";

export type HistoryImportResult = { imported: number; skipped: number; errors: string[] };

function parseDate(raw: string) {
  const br = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (br) return { day: Number(br[1]), month: Number(br[2]), year: Number(br[3].length === 2 ? `20${br[3]}` : br[3]) };
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  return null;
}

export async function importHistory(db: Db, org: { id: string; timezone: string }, text: string, now = new Date()): Promise<HistoryImportResult> {
  const result: HistoryImportResult = { imported: 0, skipped: 0, errors: [] };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((l) => !/^data[;,\t]/i.test(l));
  for (const [i, line] of lines.entries()) {
    const cols = line.split(/[;\t]/).map((c) => c.trim());
    const [dateRaw, timeRaw, name, phone, barber, service] = cols;
    const date = dateRaw ? parseDate(dateRaw) : null;
    const time = timeRaw?.match(/^(\d{1,2})[:h](\d{2})?$/);
    if (!date || !time || !name || !phone || !barber || !service) {
      result.skipped++;
      if (result.errors.length < 5) result.errors.push(`linha ${i + 1}: formato inválido`);
      continue;
    }
    const startsAt = zonedTime(date.year, date.month, date.day, Number(time[1]), Number(time[2] ?? 0), org.timezone);
    const r = await syncAppointment(
      db,
      org.id,
      {
        source: "import",
        external_id: createHash("sha256").update(line).digest("hex").slice(0, 32),
        starts_at: startsAt,
        status: startsAt < now ? "completed" : "scheduled",
        barber: { name: barber },
        service: { name: service },
        customer: { name, phone },
      },
      now,
    );
    if (r.ok) result.imported++;
    else {
      result.skipped++;
      if (result.errors.length < 5) result.errors.push(`linha ${i + 1}: ${r.error}`);
    }
  }
  return result;
}
