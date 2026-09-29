// API de integração: POST /api/v1/appointments
// Authorization: Bearer vc_live_...   (Configurações → Integrações)
// Corpo: um atendimento ou { "appointments": [...] } (até 500).
import { z } from "zod";
import { db } from "@/db";
import { readBodyLimited, tooLarge } from "@/lib/http";
import { authenticateApiKey } from "@/modules/integrations/api-keys";
import { externalAppointmentSchema, syncAppointment } from "@/modules/integrations/sync";
import { hitRateLimit, retryMessage } from "@/modules/security/rate-limit";

const bodySchema = z.union([
  z.object({ appointments: z.array(externalAppointmentSchema).min(1).max(500) }),
  externalAppointmentSchema,
]);

export async function POST(req: Request) {
  const organizationId = await authenticateApiKey(db, req.headers.get("authorization"));
  if (!organizationId) return Response.json({ error: "chave de API inválida" }, { status: 401 });
  // 120 chamadas/min por chave: folgado para sincronização normal, mas barra abuso de uma chave vazada.
  const limit = await hitRateLimit(db, `apikey:${organizationId}`, 120, 60);
  if (!limit.allowed) return Response.json({ error: retryMessage(limit.retryAfterSec) }, { status: 429 });
  // ~500 atendimentos cabem folgados em 1 MB.
  const raw = await readBodyLimited(req, 1_000_000);
  if (raw === null) return tooLarge();
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    json = null;
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "payload inválido", issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const items = "appointments" in parsed.data ? parsed.data.appointments : [parsed.data];
  const results = [];
  for (const item of items) results.push(await syncAppointment(db, organizationId, item));
  const failed = results.filter((r) => !r.ok).length;
  return Response.json({ results, failed }, { status: failed === results.length ? 422 : 200 });
}
