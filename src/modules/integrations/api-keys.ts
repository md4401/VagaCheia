import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { apiKeys } from "@/db/schema";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Cria a chave e devolve o valor em claro UMA vez (não fica salvo). */
export async function createApiKey(db: Db, organizationId: string, name: string) {
  const key = `vc_live_${randomBytes(24).toString("base64url")}`;
  await db.insert(apiKeys).values({ organizationId, name, keyPrefix: key.slice(0, 12), keyHash: hash(key) });
  return key;
}

export async function revokeApiKey(db: Db, organizationId: string, id: string) {
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.organizationId, organizationId)));
}

/** Autentica "Authorization: Bearer vc_live_..." e devolve a organização. */
export async function authenticateApiKey(db: Db, header: string | null) {
  const key = header?.match(/^Bearer\s+(vc_live_[\w-]+)$/)?.[1];
  if (!key) return null;
  const [row] = await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.keyHash, hash(key)), isNull(apiKeys.revokedAt)))
    .returning({ organizationId: apiKeys.organizationId });
  return row?.organizationId ?? null;
}
