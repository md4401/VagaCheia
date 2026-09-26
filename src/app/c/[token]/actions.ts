"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { str } from "@/lib/actions";
import { cancelFromPortal, setOffersConsent } from "@/modules/portal/service";

export async function portalCancelAction(form: FormData) {
  const token = str(form, "token");
  const ok = await cancelFromPortal(db, token, str(form, "id"));
  redirect(`/c/${token}?${ok ? "cancelled=1" : "error=1"}`);
}

export async function portalConsentAction(form: FormData) {
  const token = str(form, "token");
  await setOffersConsent(db, token, str(form, "value") === "on");
  redirect(`/c/${token}?consent=1`);
}
