// Assinaturas recorrentes do Mercado Pago (API /preapproval).
// Fluxo: criamos a assinatura "pending" → cliente paga no init_point →
// webhook avisa → consultamos o status e atualizamos a nossa tabela.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Plan, SubscriptionStatus } from "@/db/schema";
import { PLANS } from "./plans";

const API = "https://api.mercadopago.com";

export function mercadoPagoEnabled() {
  return Boolean(process.env.MP_ACCESS_TOKEN);
}

async function mp<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...init?.headers },
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Mercado Pago ${res.status}: ${json.message ?? "erro"}`);
  return json;
}

export async function createPreapproval(input: { organizationId: string; plan: Plan; payerEmail: string; shopName: string }) {
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const plan = PLANS[input.plan];
  return mp<{ id: string; init_point: string }>("/preapproval", {
    method: "POST",
    body: JSON.stringify({
      reason: `VagaCheia ${plan.name} — ${input.shopName}`,
      external_reference: `${input.organizationId}:${input.plan}`,
      payer_email: input.payerEmail,
      back_url: `${appUrl}/app/billing?return=1`,
      status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: plan.priceCents / 100, currency_id: "BRL" },
    }),
  });
}

/**
 * Mesmo endpoint, agora para a assinatura de um pacote de cortes de um
 * cliente final (não da barbearia). external_reference usa o prefixo
 * "pkg:" para o webhook distinguir das assinaturas de plano.
 */
export async function createCustomerPackagePreapproval(input: {
  subscriptionId: string;
  payerEmail: string;
  shopName: string;
  totalCuts: number;
  priceCents: number;
}) {
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return mp<{ id: string; init_point: string }>("/preapproval", {
    method: "POST",
    body: JSON.stringify({
      reason: `${input.shopName} — pacote de ${input.totalCuts} cortes`,
      external_reference: `pkg:${input.subscriptionId}`,
      payer_email: input.payerEmail,
      back_url: `${appUrl}/app/billing?return=1`,
      status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: input.priceCents / 100, currency_id: "BRL" },
    }),
  });
}

export function parsePackageExternalReference(ref: string | undefined) {
  if (!ref?.startsWith("pkg:")) return null;
  const subscriptionId = ref.slice(4);
  return subscriptionId || null;
}

export type Preapproval = { id: string; status: string; external_reference?: string; next_payment_date?: string };

export function getPreapproval(id: string) {
  return mp<Preapproval>(`/preapproval/${encodeURIComponent(id)}`);
}

export type Payment = { id: number; status: string; status_detail?: string; transaction_amount: number; date_approved?: string; date_created: string };

/**
 * Histórico de cobranças da assinatura (pagamentos recorrentes gerados pelo
 * preapproval carregam o mesmo external_reference). Não crítico: quem chama
 * deve tratar falhas sem quebrar a página de faturamento.
 */
export async function listPayments(externalReference: string) {
  const res = await mp<{ results: Payment[] }>(
    `/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(externalReference)}`,
  );
  return res.results ?? [];
}

export function cancelPreapproval(id: string) {
  return mp<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
}

export function mapPreapprovalStatus(status: string): SubscriptionStatus {
  switch (status) {
    case "authorized":
      return "active";
    case "paused":
      return "past_due";
    case "cancelled":
      return "cancelled";
    default:
      return "pending";
  }
}

export function parseExternalReference(ref: string | undefined) {
  const [organizationId, plan] = (ref ?? "").split(":");
  if (!organizationId || !(plan in PLANS)) return null;
  return { organizationId, plan: plan as Plan };
}

/**
 * Valida o header x-signature ("ts=...,v1=...") do Mercado Pago.
 * Manifesto: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
 */
export function verifyMercadoPagoSignature(input: { signature: string | null; requestId: string | null; dataId: string; secret: string }) {
  if (!input.signature) return false;
  const parts = Object.fromEntries(input.signature.split(",").map((p) => p.trim().split("=") as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${input.dataId.toLowerCase()};${input.requestId ? `request-id:${input.requestId};` : ""}ts:${parts.ts};`;
  const expected = createHmac("sha256", input.secret).update(manifest).digest("hex");
  const a = Buffer.from(parts.v1, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
