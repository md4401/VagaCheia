// Upsell/combo: um serviço adicional opcional no atendimento, em vez de
// modelar N serviços por atendimento (ver CLAUDE.md, "Atendimento com
// serviço adicional"). Snapshot de preço/duração no momento da escolha.
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { services } from "@/db/schema";
import { addMinutes } from "@/lib/time";

export type AddonSnapshot = { addonServiceId: string; addonPriceCents: number; addonDurationMin: number } | null;

export async function resolveAddon(
  db: DbOrTx,
  organizationId: string,
  addonServiceId: string | null | undefined,
): Promise<AddonSnapshot> {
  if (!addonServiceId) return null;
  const [addon] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, addonServiceId), eq(services.organizationId, organizationId), eq(services.active, true)));
  if (!addon) return null;
  return { addonServiceId: addon.id, addonPriceCents: addon.priceCents, addonDurationMin: addon.durationMin };
}

export function extendEndsAt(endsAt: Date, addon: AddonSnapshot) {
  return addon ? addMinutes(endsAt, addon.addonDurationMin) : endsAt;
}

export function extendPrice(priceCents: number, addon: AddonSnapshot) {
  return addon ? priceCents + addon.addonPriceCents : priceCents;
}
