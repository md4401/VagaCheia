import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { tick } from "@/modules/tick";

// Vercel Cron chama com "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json(await tick(db));
  } catch (err) {
    Sentry.captureException(err);
    throw err;
  }
}
