import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { passwordResetTokens, sessions, users } from "@/db/schema";
import { hashPassword } from "./password";

const TTL_MS = 60 * 60 * 1000; // 1 hora
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Cria um token de redefinição e devolve o valor em claro (vai só no e-mail). */
export async function createResetToken(db: Db, userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  // Um pedido novo invalida os anteriores.
  await db.update(passwordResetTokens).set({ usedAt: now }).where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  await db.insert(passwordResetTokens).values({ id: hash(token), userId, expiresAt: new Date(now.getTime() + TTL_MS) });
  return token;
}

export async function findValidResetToken(db: Db, token: string, now = new Date()) {
  const [row] = await db
    .select({ token: passwordResetTokens, user: users })
    .from(passwordResetTokens)
    .innerJoin(users, eq(users.id, passwordResetTokens.userId))
    .where(and(eq(passwordResetTokens.id, hash(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, now)));
  return row ?? null;
}

/** Troca a senha, consome o token e derruba todas as sessões do usuário. */
export async function resetPassword(db: Db, token: string, newPassword: string, now = new Date()) {
  const passwordHash = await hashPassword(newPassword);
  return db.transaction(async (tx) => {
    const [consumed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.id, hash(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, now)))
      .returning({ userId: passwordResetTokens.userId });
    if (!consumed) return null;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, consumed.userId));
    await tx.delete(sessions).where(eq(sessions.userId, consumed.userId));
    return consumed.userId;
  });
}
