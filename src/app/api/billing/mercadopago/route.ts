// Webhook de assinaturas do Mercado Pago (tópico subscription_preapproval).
// Nunca confiamos no corpo: consultamos a assinatura na API e gravamos o status.
import { db } from "@/db";
import { readBodyLimited, tooLarge } from "@/lib/http";
import {
  getPreapproval,
  mapPreapprovalStatus,
  mercadoPagoEnabled,
  parseExternalReference,
  parsePackageExternalReference,
  verifyMercadoPagoSignature,
} from "@/modules/billing/mercadopago";
import { updateSubscription } from "@/modules/billing/service";
import { applyPackagePayment } from "@/modules/packages/billing";

export async function POST(req: Request) {
  if (!mercadoPagoEnabled()) return new Response("disabled", { status: 404 });
  const url = new URL(req.url);
  const raw = await readBodyLimited(req, 64_000);
  if (raw === null) return tooLarge();
  let body: { type?: string; data?: { id?: string } } = {};
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    body = {};
  }
  const type = body.type ?? url.searchParams.get("type");
  const dataId = body.data?.id ?? url.searchParams.get("data.id");
  if (!dataId) return Response.json({ ignored: true });

  const secret = process.env.MP_WEBHOOK_SECRET;
  if (
    !secret ||
    !verifyMercadoPagoSignature({
      signature: req.headers.get("x-signature"),
      requestId: req.headers.get("x-request-id"),
      dataId,
      secret,
    })
  ) {
    return new Response("invalid signature", { status: 401 });
  }
  if (type !== "subscription_preapproval") return Response.json({ ignored: true });

  const pre = await getPreapproval(dataId);

  const packageSubscriptionId = parsePackageExternalReference(pre.external_reference);
  if (packageSubscriptionId) {
    await applyPackagePayment(db, packageSubscriptionId, mapPreapprovalStatus(pre.status), pre.next_payment_date ?? null);
    return Response.json({ ok: true });
  }

  const ref = parseExternalReference(pre.external_reference);
  if (!ref) return Response.json({ ignored: true });
  await updateSubscription(db, ref.organizationId, {
    plan: ref.plan,
    status: mapPreapprovalStatus(pre.status),
    provider: "mercadopago",
    providerSubscriptionId: pre.id,
    currentPeriodEnd: pre.next_payment_date ? new Date(pre.next_payment_date) : null,
  });
  return Response.json({ ok: true });
}
