import type { Plan, SubscriptionStatus } from "@/db/schema";

export const PLANS: Record<Plan, { name: string; priceCents: number; maxBarbers: number | null; description: string }> = {
  start: { name: "Start", priceCents: 7900, maxBarbers: 2, description: "Até 2 barbeiros" },
  pro: { name: "Pro", priceCents: 14900, maxBarbers: 5, description: "Até 5 barbeiros" },
  business: { name: "Business", priceCents: 29900, maxBarbers: null, description: "Barbeiros ilimitados" },
};

/** Dias de tolerância após falha de pagamento antes de pausar as campanhas. */
export const GRACE_DAYS = 5;

export type SubscriptionLike = {
  plan: Plan;
  status: SubscriptionStatus;
  trialEndsAt: Date;
  currentPeriodEnd: Date | null;
};

/** A barbearia pode rodar campanhas (enviar mensagens) agora? */
export function isEntitled(sub: SubscriptionLike | null | undefined, now = new Date()) {
  if (!sub) return false;
  if (sub.status === "active") return true;
  if (sub.trialEndsAt > now) return true; // em teste (inclusive aguardando o 1º pagamento)
  if (sub.status === "past_due" && sub.currentPeriodEnd) {
    return now.getTime() < sub.currentPeriodEnd.getTime() + GRACE_DAYS * 86_400_000;
  }
  return false;
}

export function trialDaysLeft(sub: SubscriptionLike, now = new Date()) {
  return Math.max(0, Math.ceil((sub.trialEndsAt.getTime() - now.getTime()) / 86_400_000));
}
