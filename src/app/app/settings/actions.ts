"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { str } from "@/lib/actions";
import { requireUser } from "@/modules/auth/session";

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
  })
  .refine((v) => v.closeHour > v.openHour, "O fechamento precisa ser depois da abertura")
  .refine((v) => v.sendUntilHour > v.sendFromHour, "A janela de envio precisa terminar depois de começar");

export async function saveSettingsAction(form: FormData) {
  const { org } = await requireUser();
  const parsed = schema.safeParse({
    name: str(form, "name"),
    openHour: str(form, "openHour"),
    closeHour: str(form, "closeHour"),
    sendFromHour: str(form, "sendFromHour"),
    sendUntilHour: str(form, "sendUntilHour"),
    workDays: form.getAll("workDays"),
    whatsappPhoneNumberId: str(form, "whatsappPhoneNumberId"),
  });
  if (!parsed.success) redirect(`/app/settings?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const v = parsed.data;
  try {
    await db
      .update(organizations)
      .set({ ...v, whatsappPhoneNumberId: v.whatsappPhoneNumberId || null })
      .where(eq(organizations.id, org.id));
  } catch {
    redirect("/app/settings?error=Esse número de WhatsApp já está ligado a outra barbearia");
  }
  redirect("/app/settings?saved=1");
}
