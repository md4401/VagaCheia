"use server";

import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { str } from "@/lib/actions";
import { hashPassword, verifyPassword } from "@/modules/auth/password";
import { createSession, getCurrentSessionId, requireUser } from "@/modules/auth/session";
import { removeSubscription, saveSubscription, type PushSubscriptionInput } from "@/modules/push/service";

export async function updateProfileAction(form: FormData) {
  const { user } = await requireUser();
  const photoUrl = str(form, "photoUrl");
  await db
    .update(users)
    .set({
      photoUrl: photoUrl || null,
      weeklyEmailEnabled: str(form, "weeklyEmailEnabled") === "on",
      dailySummaryEnabled: str(form, "dailySummaryEnabled") === "on",
    })
    .where(eq(users.id, user.id));
  redirect("/app/account?profileSaved=1");
}

export async function changePasswordAction(form: FormData) {
  const { user } = await requireUser();
  if (!(await verifyPassword(str(form, "current"), user.passwordHash))) redirect("/app/account?error=Senha atual incorreta");
  const next = str(form, "next");
  if (next.length < 8) redirect("/app/account?error=A nova senha precisa de pelo menos 8 caracteres");
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id));
  // Derruba as outras sessões e abre uma nova neste aparelho.
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await createSession(user.id);
  redirect("/app/account?saved=1");
}

/** Encerra uma sessão específica (ex.: aparelho perdido) — nunca a atual, use "sair" para isso. */
export async function revokeSessionAction(form: FormData) {
  const { user } = await requireUser();
  const currentId = await getCurrentSessionId();
  const id = str(form, "id");
  if (id === currentId) redirect("/app/account?error=Use “Sair” para encerrar a sessão atual");
  await db.delete(sessions).where(and(eq(sessions.id, id), eq(sessions.userId, user.id)));
  redirect("/app/account?sessionRevoked=1");
}

/** Encerra todas as outras sessões, mantendo apenas a atual. */
export async function revokeOtherSessionsAction() {
  const { user } = await requireUser();
  const currentId = await getCurrentSessionId();
  const filters = [eq(sessions.userId, user.id), ...(currentId ? [ne(sessions.id, currentId)] : [])];
  await db.delete(sessions).where(and(...filters));
  redirect("/app/account?sessionRevoked=1");
}

/** Chamada direto pelo componente cliente (não é um <form>): registra a assinatura de push deste aparelho. */
export async function subscribePushAction(subscription: PushSubscriptionInput) {
  const { user, org } = await requireUser();
  await saveSubscription(db, org.id, user.id, subscription);
}

export async function unsubscribePushAction(endpoint: string) {
  await requireUser();
  await removeSubscription(db, endpoint);
}
