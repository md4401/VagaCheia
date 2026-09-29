"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { redirectWithError, str } from "@/lib/actions";
import { cancelFromPortal, joinWaitlistFromPortal, rescheduleFromPortal, setOffersConsent } from "@/modules/portal/service";

export async function portalCancelAction(form: FormData) {
  const token = str(form, "token");
  const ok = await cancelFromPortal(db, token, str(form, "id"));
  redirect(`/c/${token}?${ok ? "cancelled=1" : "error=1"}`);
}

export async function portalRescheduleAction(form: FormData) {
  const token = str(form, "token");
  const back = `/c/${token}`;
  try {
    await rescheduleFromPortal(db, token, str(form, "id"), { date: str(form, "date"), time: str(form, "time") });
  } catch (err) {
    redirectWithError(back, err);
  }
  redirect(`${back}?rescheduled=1`);
}

export async function portalConsentAction(form: FormData) {
  const token = str(form, "token");
  await setOffersConsent(db, token, str(form, "value") === "on");
  redirect(`/c/${token}?consent=1`);
}

export async function portalJoinWaitlistAction(form: FormData) {
  const token = str(form, "token");
  await joinWaitlistFromPortal(db, token);
  redirect(`/c/${token}?waitlisted=1`);
}
