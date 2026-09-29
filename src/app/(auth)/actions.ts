"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { barbers, organizations, services, users } from "@/db/schema";
import { str } from "@/lib/actions";
import { capture } from "@/modules/analytics";
import { hashPassword, verifyPassword } from "@/modules/auth/password";
import { createSession, destroySession, requireUser } from "@/modules/auth/session";
import { ensureSubscription } from "@/modules/billing/service";
import { sendEmail } from "@/modules/email";
import { passwordResetEmail, verifyEmailEmail, welcomeEmail } from "@/modules/email/templates";
import { createResetToken, resetPassword } from "@/modules/auth/password-reset";
import { createVerificationToken, verifyEmailToken } from "@/modules/auth/email-verification";
import { clientIp, hitRateLimit, isRateLimited, resetRateLimit, retryMessage } from "@/modules/security/rate-limit";

export async function login(form: FormData) {
  const email = str(form, "email").toLowerCase();
  // Força bruta: conta só tentativas erradas, por IP e por conta.
  const ip = await clientIp();
  const limits = [
    [`login:ip:${ip}`, 30],
    [`login:email:${email}`, 8],
  ] as const;
  for (const [key, limit] of limits) {
    const r = await isRateLimited(db, key, limit, 15 * 60);
    if (!r.allowed) redirect(`/login?error=${encodeURIComponent(retryMessage(r.retryAfterSec))}`);
  }
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !(await verifyPassword(str(form, "password"), user.passwordHash))) {
    for (const [key, limit] of limits) await hitRateLimit(db, key, limit, 15 * 60);
    redirect("/login?error=E-mail ou senha inválidos");
  }
  await resetRateLimit(db, `login:email:${email}`);
  await createSession(user.id);
  redirect("/app");
}

const signupSchema = z.object({
  shopName: z.string().min(2, "Informe o nome da barbearia"),
  name: z.string().min(2, "Informe seu nome"),
  email: z.email("E-mail inválido"),
  password: z.string().min(8, "A senha precisa de pelo menos 8 caracteres"),
});

function slugify(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function signup(form: FormData) {
  const parsed = signupSchema.safeParse({
    shopName: str(form, "shopName"),
    name: str(form, "name"),
    email: str(form, "email").toLowerCase(),
    password: str(form, "password"),
  });
  if (!parsed.success) redirect(`/signup?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const input = parsed.data;
  const limited = await hitRateLimit(db, `signup:ip:${await clientIp()}`, 5, 60 * 60);
  if (!limited.allowed) redirect(`/signup?error=${encodeURIComponent(retryMessage(limited.retryAfterSec))}`);
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
  if (exists) redirect("/signup?error=Já existe uma conta com esse e-mail");

  const passwordHash = await hashPassword(input.password);
  const created = await db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({
        name: input.shopName,
        slug: `${slugify(input.shopName)}-${Math.random().toString(36).slice(2, 6)}`,
        workDays: [1, 2, 3, 4, 5, 6],
      })
      .returning();
    // Pontos de partida para a barbearia não começar vazia.
    await tx.insert(services).values([
      { organizationId: org.id, name: "Corte", durationMin: 40, priceCents: 6000 },
      { organizationId: org.id, name: "Corte + Barba", durationMin: 60, priceCents: 8000 },
      { organizationId: org.id, name: "Barba", durationMin: 30, priceCents: 4000 },
    ]);
    await tx.insert(barbers).values({ organizationId: org.id, name: input.name });
    await ensureSubscription(tx, org.id); // 30 dias de teste
    const [user] = await tx
      .insert(users)
      .values({ organizationId: org.id, name: input.name, email: input.email, passwordHash, role: "owner" })
      .returning();
    return { userId: user.id, orgId: org.id };
  });
  await createSession(created.userId);
  await sendEmail(welcomeEmail(input.email, input.name, input.shopName));
  const verifyToken = await createVerificationToken(db, created.userId);
  await sendEmail(verifyEmailEmail(input.email, verifyToken));
  capture(`org:${created.orgId}`, "organization.signed_up", { $groups: { organization: created.orgId } });
  redirect("/app?welcome=1");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function confirmEmailAction(form: FormData) {
  const token = str(form, "token");
  const userId = await verifyEmailToken(db, token);
  if (!userId) redirect("/login?error=Link de confirmação inválido ou expirado");
  redirect("/app?verified=1");
}

/** Reenvia o e-mail de confirmação para o dono logado (barbeiro não passa por aqui). */
export async function resendVerificationAction() {
  const { user } = await requireUser();
  if (user.emailVerifiedAt) redirect("/app");
  const token = await createVerificationToken(db, user.id);
  await sendEmail(verifyEmailEmail(user.email, token));
  redirect("/app?resent=1");
}

/** Sempre responde igual, exista ou não a conta (não revela e-mails cadastrados). */
export async function requestPasswordReset(form: FormData) {
  const email = str(form, "email").toLowerCase();
  const ip = await clientIp();
  const byIp = await hitRateLimit(db, `reset:ip:${ip}`, 10, 60 * 60);
  const byEmail = await hitRateLimit(db, `reset:email:${email}`, 3, 60 * 60);
  if (byIp.allowed && byEmail.allowed) {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (user) await sendEmail(passwordResetEmail(user.email, await createResetToken(db, user.id)));
  }
  redirect("/forgot?sent=1");
}

export async function resetPasswordAction(form: FormData) {
  const token = str(form, "token");
  const password = str(form, "password");
  if (password.length < 8) redirect(`/reset/${encodeURIComponent(token)}?error=A senha precisa de pelo menos 8 caracteres`);
  if (password !== str(form, "confirm")) redirect(`/reset/${encodeURIComponent(token)}?error=As senhas não conferem`);
  const userId = await resetPassword(db, token, password);
  if (!userId) redirect("/forgot?error=Link inválido ou expirado. Peça um novo.");
  await createSession(userId);
  redirect("/app");
}
