"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { str } from "@/lib/actions";
import { hashPassword, verifyPassword } from "@/modules/auth/password";
import { createSession, requireUser } from "@/modules/auth/session";

export async function updateProfileAction(form: FormData) {
  const { user } = await requireUser();
  const photoUrl = str(form, "photoUrl");
  await db
    .update(users)
    .set({ photoUrl: photoUrl || null, weeklyEmailEnabled: str(form, "weeklyEmailEnabled") === "on" })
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
