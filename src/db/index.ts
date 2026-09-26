import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

const globalForDb = globalThis as unknown as { __vagacheiaSql?: postgres.Sql };

function connectionString() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada");
  return url;
}

// Pooler de transação (Supavisor/PgBouncer, ex.: Supabase porta 6543) não
// mantém sessão entre queries: prepared statements precisam ser desligados,
// e cada instância serverless deve abrir poucas conexões (o pooler já
// multiplexa muitas instâncias em poucas conexões reais no Postgres).
const url = new URL(connectionString());
const usesPooler = url.port === "6543" || url.searchParams.get("pgbouncer") === "true";

// Reaproveita a conexão entre hot reloads do Next em desenvolvimento.
const sql =
  globalForDb.__vagacheiaSql ??
  postgres(connectionString(), {
    max: Number(process.env.DB_POOL_MAX ?? (usesPooler ? 3 : 10)),
    prepare: !usesPooler,
  });
if (process.env.NODE_ENV !== "production") globalForDb.__vagacheiaSql = sql;

export const db: Db = drizzle(sql, { schema });
export { sql, schema };
