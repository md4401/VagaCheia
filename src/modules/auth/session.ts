// Sessão simples por cookie httpOnly. O token nunca é salvo em claro no banco.
// (Substituível por Supabase Auth sem mudar o resto: só getCurrentUser importa.)
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { organizations, sessions, users } from "@/db/schema";

const COOKIE = "vc_session";
const TTL_DAYS = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86_400_000);
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  store.delete(COOKIE);
}

export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ user: users, org: organizations, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(sessions.id, hashToken(token)));
  if (!row || row.session.expiresAt < new Date()) return null;
  return { user: row.user, org: row.org };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** Id (hash) da sessão atual, para destacar/excluir na lista de "sessões ativas". */
export async function getCurrentSessionId() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? hashToken(token) : null;
}

/** Para páginas e actions do painel: garante sessão e devolve o tenant. */
export async function requireUser() {
  const current = await getCurrentUser();
  if (!current) redirect("/login");
  return current;
}

/** Páginas de gestão: barbeiro é mandado para a própria agenda. */
export async function requireOwner() {
  const current = await requireUser();
  if (current.user.role !== "owner") redirect("/app/me");
  return current;
}
