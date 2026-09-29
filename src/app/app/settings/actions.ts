"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { locations, organizations } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { cookies } from "next/headers";
import { requireOwner } from "@/modules/auth/session";
import { createApiKey, revokeApiKey } from "@/modules/integrations/api-keys";
import { testWhatsAppConnection } from "@/modules/messaging/whatsapp-provider";

const hour = z.coerce.number().int().min(0).max(24);
const schema = z
  .object({
    name: z.string().min(2),
    openHour: hour,
    closeHour: hour,
    sendFromHour: hour,
    sendUntilHour: hour,
    workDays: z.array(z.coerce.number().int().min(0).max(6)),
    whatsappPhoneNumberId: z.string().regex(/^\d*$/, "phone_number_id deve ter só números"),
    holdoutPercent: z.coerce.number().int().min(0).max(50),
    contactPhone: z.string(),
    address: z.string(),
  })
  .refine((v) => v.closeHour > v.openHour, "O fechamento precisa ser depois da abertura")
  .refine((v) => v.sendUntilHour > v.sendFromHour, "A janela de envio precisa terminar depois de começar");

export async function saveSettingsAction(form: FormData) {
  const { org } = await requireOwner();
  const parsed = schema.safeParse({
    name: str(form, "name"),
    openHour: str(form, "openHour"),
    closeHour: str(form, "closeHour"),
    sendFromHour: str(form, "sendFromHour"),
    sendUntilHour: str(form, "sendUntilHour"),
    workDays: form.getAll("workDays"),
    whatsappPhoneNumberId: str(form, "whatsappPhoneNumberId"),
    holdoutPercent: str(form, "holdoutPercent") || "0",
    contactPhone: str(form, "contactPhone"),
    address: str(form, "address"),
  });
  if (!parsed.success) redirect(`/app/settings?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const v = parsed.data;
  // Mudar a % redistribui os grupos: o experimento recomeça do zero.
  const holdoutStartedAt =
    v.holdoutPercent === 0 ? null : v.holdoutPercent !== org.holdoutPercent ? new Date() : org.holdoutStartedAt;
  try {
    await db
      .update(organizations)
      .set({
        ...v,
        holdoutStartedAt,
        whatsappPhoneNumberId: v.whatsappPhoneNumberId || null,
        contactPhone: v.contactPhone ? (normalizePhone(v.contactPhone) ?? v.contactPhone) : null,
        address: v.address || null,
      })
      .where(eq(organizations.id, org.id));
  } catch {
    redirect("/app/settings?error=Esse número de WhatsApp já está ligado a outra barbearia");
  }
  redirect("/app/settings?saved=1");
}

export async function testWhatsAppAction(form: FormData) {
  const { org } = await requireOwner();
  const phoneNumberId = str(form, "whatsappPhoneNumberId") || org.whatsappPhoneNumberId;
  if (!phoneNumberId) redirect("/app/settings?wa_error=Informe o Phone number ID e salve antes de testar");
  let ok: string;
  try {
    const result = await testWhatsAppConnection(phoneNumberId);
    ok = `${result.verifiedName} · ${result.displayPhoneNumber}`;
  } catch (err) {
    redirect(`/app/settings?wa_error=${encodeURIComponent(err instanceof Error ? err.message : "Falha ao conectar")}`);
  }
  redirect(`/app/settings?wa_ok=${encodeURIComponent(ok)}`);
}

export async function createApiKeyAction(form: FormData) {
  const { org } = await requireOwner();
  const key = await createApiKey(db, org.id, str(form, "name") || "Integração");
  // Mostrada uma única vez, via cookie curto (nunca na URL).
  (await cookies()).set("vc_new_key", key, { httpOnly: true, sameSite: "strict", path: "/app/settings", maxAge: 120 });
  redirect("/app/settings?key=1#integracoes");
}

export async function revokeApiKeyAction(form: FormData) {
  const { org } = await requireOwner();
  await revokeApiKey(db, org.id, str(form, "id"));
  redirect("/app/settings#integracoes");
}

export async function createLocationAction(form: FormData) {
  const { org } = await requireOwner();
  const name = str(form, "name");
  if (!name) redirect("/app/settings?error=Informe o nome da unidade#unidades");
  await db.insert(locations).values({ organizationId: org.id, name, address: str(form, "address") || null });
  redirect("/app/settings#unidades");
}

export async function deleteLocationAction(form: FormData) {
  const { org } = await requireOwner();
  await db.delete(locations).where(and(eq(locations.id, str(form, "id")), eq(locations.organizationId, org.id)));
  redirect("/app/settings#unidades");
}
