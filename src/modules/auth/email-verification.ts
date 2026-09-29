// Verificação de e-mail: mesmo padrão de token de password-reset.ts (hash
// salvo, valor em claro só no e-mail), mas não bloqueia o uso do painel —
// só garante que o e-mail cadastrado existe de verdade.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { emailVerificationTokens, users } from "@/db/schema";

const TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Cria um token de verificação e devolve o valor em claro (vai só no e-mail). */
export async function createVerificationToken(db: Db, userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  // Um pedido novo invalida os anteriores.
  await db
    .update(emailVerificationTokens)
    .set({ usedAt: now })
    .where(and(eq(emailVerificationTokens.userId, userId), isNull(emailVerificationTokens.usedAt)));
  await db.insert(emailVerificationTokens).values({ id: hash(token), userId, expiresAt: new Date(now.getTime() + TTL_MS) });
  return token;
}

/** Confirma o token e marca o e-mail como verificado. Retorna o userId ou null se inválido/expirado. */
export async function verifyEmailToken(db: Db, token: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const [consumed] = await tx
      .update(emailVerificationTokens)
      .set({ usedAt: now })
      .where(and(eq(emailVerificationTokens.id, hash(token)), isNull(emailVerificationTokens.usedAt), gt(emailVerificationTokens.expiresAt, now)))
      .returning({ userId: emailVerificationTokens.userId });
    if (!consumed) return null;
    await tx.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, consumed.userId));
    return consumed.userId;
  });
}
