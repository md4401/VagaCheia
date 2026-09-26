// Limite de tentativas em janela fixa, guardado no Postgres (sem Redis).
// Um único UPSERT atômico: seguro com várias instâncias do app.
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import type { Db } from "@/db";
import { rateLimits } from "@/db/schema";
import { eq } from "drizzle-orm";

export type RateLimitResult = { allowed: boolean; retryAfterSec: number };

export async function hitRateLimit(db: Db, key: string, limit: number, windowSec: number, now = new Date()): Promise<RateLimitResult> {
  const nowIso = now.toISOString();
  const rows = (await db.execute(sql`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, ${nowIso}::timestamptz, 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start <= ${nowIso}::timestamptz - make_interval(secs => ${windowSec})
                   THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE WHEN rate_limits.window_start <= ${nowIso}::timestamptz - make_interval(secs => ${windowSec})
                   THEN ${nowIso}::timestamptz ELSE rate_limits.window_start END
    RETURNING count, window_start`)) as unknown as { count: number; window_start: Date }[];
  const { count, window_start } = rows[0];
  const retryAfterSec = Math.max(1, Math.ceil((new Date(window_start).getTime() + windowSec * 1000 - now.getTime()) / 1000));
  return { allowed: count <= limit, retryAfterSec };
}

/** Consulta sem contar: a janela ainda está estourada? (para contar só falhas) */
export async function isRateLimited(db: Db, key: string, limit: number, windowSec: number, now = new Date()): Promise<RateLimitResult> {
  const [row] = await db.select().from(rateLimits).where(eq(rateLimits.key, key));
  if (!row) return { allowed: true, retryAfterSec: 0 };
  const windowEnd = row.windowStart.getTime() + windowSec * 1000;
  if (windowEnd <= now.getTime() || row.count < limit) return { allowed: true, retryAfterSec: 0 };
  return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowEnd - now.getTime()) / 1000)) };
}

export async function resetRateLimit(db: Db, key: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

/** IP do cliente (atrás de proxy/Vercel vem em x-forwarded-for). */
export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export function retryMessage(retryAfterSec: number) {
  const minutes = Math.ceil(retryAfterSec / 60);
  return `Muitas tentativas. Tente de novo em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`;
}
