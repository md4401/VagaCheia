"use server";

import { randomBytes } from "node:crypto";
import { and, eq, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { barbers, services, users } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { hashPassword } from "@/modules/auth/password";
import { requireOwner } from "@/modules/auth/session";
import { checkBarberLimit } from "@/modules/billing/service";
import { sendEmail } from "@/modules/email";
import { barberInviteEmail } from "@/modules/email/templates";

function phoneOrNull(raw: string) {
  return raw ? normalizePhone(raw) : null;
}

export async function addBarberAction(form: FormData) {
  const { org } = await requireOwner();
  const name = str(form, "name");
  const limit = await checkBarberLimit(db, org.id);
  if (limit) redirect(`/app/barbers?error=${encodeURIComponent(limit)}`);
  if (str(form, "phone") && !phoneOrNull(str(form, "phone"))) redirect("/app/barbers?error=Telefone inválido");
  if (name) await db.insert(barbers).values({ organizationId: org.id, name, phone: phoneOrNull(str(form, "phone")) }).onConflictDoNothing();
  revalidatePath("/app/barbers");
}

export async function updateBarberPhoneAction(form: FormData) {
  const { org } = await requireOwner();
  const raw = str(form, "phone");
  const phone = phoneOrNull(raw);
  if (raw && !phone) redirect("/app/barbers?error=Telefone inválido");
  try {
    await db
      .update(barbers)
      .set({ phone })
      .where(and(eq(barbers.id, str(form, "id")), eq(barbers.organizationId, org.id)));
  } catch {
    redirect("/app/barbers?error=Esse telefone já está em outro barbeiro");
  }
  revalidatePath("/app/barbers");
}

export async function toggleBarberAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const [barber] = await db.select().from(barbers).where(and(eq(barbers.id, id), eq(barbers.organizationId, org.id)));
  if (!barber) return;
  if (!barber.active) {
    const limit = await checkBarberLimit(db, org.id);
    if (limit) redirect(`/app/barbers?error=${encodeURIComponent(limit)}`);
  }
  await db.update(barbers).set({ active: not(barbers.active) }).where(eq(barbers.id, id));
  revalidatePath("/app/barbers");
}

/** Cria o acesso do barbeiro com senha provisória (mostrada uma vez e enviada por e-mail). */
export async function inviteBarberAction(form: FormData) {
  const { org } = await requireOwner();
  const email = str(form, "email").toLowerCase();
  const barberId = str(form, "id");
  const [barber] = await db.select().from(barbers).where(and(eq(barbers.id, barberId), eq(barbers.organizationId, org.id)));
  if (!barber || !/^\S+@\S+\.\S+$/.test(email)) redirect("/app/barbers?error=Informe um e-mail válido");
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) redirect("/app/barbers?error=Já existe um usuário com esse e-mail");
  const password = randomBytes(6).toString("base64url");
  await db.insert(users).values({
    organizationId: org.id,
    name: barber.name,
    email,
    passwordHash: await hashPassword(password),
    role: "barber",
    barberId: barber.id,
  });
  await sendEmail(barberInviteEmail(email, org.name, password));
  // Senha só em cookie httpOnly de 2 min (nunca na URL/histórico do navegador).
  (await cookies()).set("vc_invite", JSON.stringify({ email, password }), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/app/barbers",
    maxAge: 120,
  });
  redirect("/app/barbers?invited=1");
}

export async function addServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  if (name && durationMin > 0 && priceCents >= 0) {
    await db.insert(services).values({ organizationId: org.id, name, durationMin, priceCents });
  }
  revalidatePath("/app/services");
}

export async function toggleServiceAction(form: FormData) {
  const { org } = await requireOwner();
  await db
    .update(services)
    .set({ active: not(services.active) })
    .where(and(eq(services.id, str(form, "id")), eq(services.organizationId, org.id)));
  revalidatePath("/app/services");
}
