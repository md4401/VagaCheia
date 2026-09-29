// Aviso de trial acabando: o painel já mostra um banner quando faltam 7 dias
// (ver src/app/app/layout.tsx), mas só quem loga vê. Esse e-mail avisa quem
// não voltou a abrir o painel — a causa mais comum de perder a conversão
// sem ninguém perceber.
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { organizations, subscriptions, users } from "@/db/schema";
import { sendEmail } from "./index";
import { trialReminderEmail } from "./templates";

const REMIND_DAYS_BEFORE = 3;
const DAY_MS = 86_400_000;

export async function sendTrialReminders(db: Db, now = new Date()) {
  const threshold = new Date(now.getTime() + REMIND_DAYS_BEFORE * DAY_MS);
  const candidates = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.status, "trialing"),
        gt(subscriptions.trialEndsAt, now),
        lte(subscriptions.trialEndsAt, threshold),
        isNull(subscriptions.trialReminderSentAt),
      ),
    );
  let sent = 0;
  for (const sub of candidates) {
    const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, sub.organizationId));
    const owners = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.organizationId, sub.organizationId), eq(users.role, "owner")));
    await db
      .update(subscriptions)
      .set({ trialReminderSentAt: now })
      .where(eq(subscriptions.organizationId, sub.organizationId));
    if (owners.length === 0 || !org) continue;
    const daysLeft = Math.max(1, Math.ceil((sub.trialEndsAt.getTime() - now.getTime()) / DAY_MS));
    await sendEmail(
      trialReminderEmail(
        owners.map((o) => o.email),
        org.name,
        daysLeft,
      ),
    );
    sent++;
  }
  return sent;
}
