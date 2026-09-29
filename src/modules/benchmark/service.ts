// ÚNICA exceção documentada à regra de isolamento por organization_id (ver
// CLAUDE.md, "Benchmark entre barbearias"). Regras estritas, só para este
// módulo: apenas agregados (nunca uma linha por organização), o resultado
// exposto é sempre um número comparado ao da própria barbearia — nunca uma
// lista nem um nome de barbearia alheia — e a consulta nunca aceita um
// organization_id de outra conta como parâmetro.
import { sql } from "drizzle-orm";
import type { Db } from "@/db";

/** Amostra mínima de vagas na rede para o número não ser só ruído. */
const MIN_NETWORK_SLOTS = 20;

export type NetworkRecoveryRate = { rate: number; sampleSize: number } | null;

/** Taxa média de recuperação de vagas em toda a rede VagaCheia num período — agregado, sem quebra por barbearia. */
export async function networkRecoveryRate(db: Db, start: Date, end: Date): Promise<NetworkRecoveryRate> {
  const [row] = (await db.execute(sql`
    SELECT
      count(*) FILTER (WHERE status = 'filled')::int AS filled,
      count(*) FILTER (WHERE status IN ('filled', 'expired'))::int AS total
    FROM open_slots
    WHERE created_at >= ${start.toISOString()}::timestamptz AND created_at < ${end.toISOString()}::timestamptz
  `)) as unknown as { filled: number; total: number }[];
  if (!row || row.total < MIN_NETWORK_SLOTS) return null;
  return { rate: row.filled / row.total, sampleSize: row.total };
}
