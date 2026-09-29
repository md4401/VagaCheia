"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/modules/auth/session";

export async function markNotificationsSeenAction() {
  const { user } = await requireUser();
  await db.update(users).set({ notificationsSeenAt: new Date() }).where(eq(users.id, user.id));
  redirect("/app/notifications");
}
