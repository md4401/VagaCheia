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

// Reaproveita a conexão entre hot reloads do Next em desenvolvimento.
const sql = globalForDb.__vagacheiaSql ?? postgres(connectionString(), { max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.__vagacheiaSql = sql;

export const db: Db = drizzle(sql, { schema });
export { sql, schema };
