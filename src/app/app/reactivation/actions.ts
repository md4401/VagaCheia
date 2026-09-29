"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { orgIsEntitled } from "@/modules/billing/service";
import { requireOwner } from "@/modules/auth/session";
import { sendMessage } from "@/modules/messaging";
import { reactivationMessage } from "@/modules/messaging/copy";
import { portalUrl } from "@/lib/urls";

export async function sendReactivationAction(form: FormData) {
  const { org } = await requireOwner();
  if (!(await orgIsEntitled(db, org.id))) {
    redirect("/app/reactivation?error=Assine um plano para enviar campanhas de reativação");
  }
  const ids = form.getAll("customerId").map(String);
  let sent = 0;
  for (const id of ids) {
    const [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.organizationId, org.id), isNull(customers.deletedAt), eq(customers.optedIn, true)));
    if (!customer) continue;
    await sendMessage(db, {
      organizationId: org.id,
      customerId: customer.id,
      kind: "reactivation",
      message: reactivationMessage(customer.phone, {
        customerName: customer.name,
        shopName: org.name,
        portalLink: portalUrl(customer.portalToken),
      }),
    });
    sent++;
  }
  redirect(`/app/reactivation?sent=${sent}`);
}
