import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mapPreapprovalStatus, parseExternalReference, verifyMercadoPagoSignature } from "@/modules/billing/mercadopago";
import { GRACE_DAYS, isEntitled, trialDaysLeft } from "@/modules/billing/plans";
import { bucketOf, isHoldout } from "@/modules/experiments/holdout";

const now = new Date("2026-09-25T12:00:00Z");
const day = 86_400_000;
const sub = (patch: object) => ({ plan: "pro" as const, status: "trialing" as const, trialEndsAt: new Date(now.getTime() + day), currentPeriodEnd: null, ...patch });

describe("direito de uso", () => {
  it("teste válido e assinatura ativa liberam campanhas", () => {
    expect(isEntitled(sub({}), now)).toBe(true);
    expect(isEntitled(sub({ status: "active", trialEndsAt: new Date(0) }), now)).toBe(true);
  });
  it("teste vencido sem assinatura bloqueia", () => {
    expect(isEntitled(sub({ trialEndsAt: new Date(now.getTime() - day) }), now)).toBe(false);
    expect(isEntitled(sub({ status: "cancelled", trialEndsAt: new Date(0) }), now)).toBe(false);
    expect(isEntitled(null, now)).toBe(false);
  });
  it("pagamento atrasado tem tolerância", () => {
    const pastDue = (daysAgo: number) =>
      sub({ status: "past_due", trialEndsAt: new Date(0), currentPeriodEnd: new Date(now.getTime() - daysAgo * day) });
    expect(isEntitled(pastDue(GRACE_DAYS - 1), now)).toBe(true);
    expect(isEntitled(pastDue(GRACE_DAYS + 1), now)).toBe(false);
  });
  it("conta dias de teste", () => {
    expect(trialDaysLeft(sub({ trialEndsAt: new Date(now.getTime() + 2.5 * day) }), now)).toBe(3);
  });
});

describe("Mercado Pago", () => {
  it("valida x-signature", () => {
    const secret = "s3cr3t";
    const ts = "1727000000";
    const v1 = createHmac("sha256", secret).update(`id:abc123;request-id:req-1;ts:${ts};`).digest("hex");
    const ok = verifyMercadoPagoSignature({ signature: `ts=${ts},v1=${v1}`, requestId: "req-1", dataId: "ABC123", secret });
    expect(ok).toBe(true);
    expect(verifyMercadoPagoSignature({ signature: `ts=${ts},v1=${v1}`, requestId: "req-2", dataId: "abc123", secret })).toBe(false);
    expect(verifyMercadoPagoSignature({ signature: null, requestId: null, dataId: "x", secret })).toBe(false);
  });
  it("mapeia status e referência", () => {
    expect(mapPreapprovalStatus("authorized")).toBe("active");
    expect(mapPreapprovalStatus("paused")).toBe("past_due");
    expect(mapPreapprovalStatus("cancelled")).toBe("cancelled");
    expect(mapPreapprovalStatus("pending")).toBe("pending");
    expect(parseExternalReference("org-1:business")).toEqual({ organizationId: "org-1", plan: "business" });
    expect(parseExternalReference("org-1:gold")).toBeNull();
  });
});

describe("grupo de controle", () => {
  it("bucket é estável e respeita a porcentagem aproximada", () => {
    expect(bucketOf("abc")).toBe(bucketOf("abc"));
    const ids = Array.from({ length: 2000 }, (_, i) => `cliente-${i}`);
    const share = ids.filter((id) => isHoldout(id, 10)).length / ids.length;
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.13);
    expect(ids.some((id) => isHoldout(id, 0))).toBe(false);
  });
});
