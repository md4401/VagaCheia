"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { str } from "@/lib/actions";
import { claimOffer, getOfferByToken, markOfferClicked } from "@/modules/bookings/claim";
import { addDefaultWaitlist } from "@/modules/waitlist/service";

export async function confirmBookingAction(form: FormData) {
  const token = str(form, "token");
  await markOfferClicked(db, token);
  const result = await claimOffer(db, token, new Date(), str(form, "addonServiceId") || null);
  redirect(`/r/${token}?status=${result.ok ? "ok" : result.reason}`);
}

export async function joinWaitlistAction(form: FormData) {
  const token = str(form, "token");
  const data = await getOfferByToken(db, token);
  if (data) {
    await addDefaultWaitlist(db, data.org.id, { customerId: data.customer.id, barberId: data.barber.id });
  }
  redirect(`/r/${token}?status=waitlisted`);
}
