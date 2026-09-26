// Worker local: roda o tick a cada 30s (ondas das campanhas + pedidos de confirmação).
// Em produção o mesmo trabalho é feito por /api/cron/tick.
import "dotenv/config";
import * as Sentry from "@sentry/nextjs";
import "../sentry.server.config";
import { db } from "../src/db";
import { tick } from "../src/modules/tick";

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 30_000);

async function loop() {
  try {
    const result = await tick(db);
    if (result.offersSent || result.confirmationRequests) console.log(new Date().toISOString(), result);
  } catch (err) {
    console.error("[worker]", err);
    Sentry.captureException(err);
  }
  setTimeout(loop, INTERVAL_MS);
}

console.log(`worker rodando a cada ${INTERVAL_MS / 1000}s`);
loop();
