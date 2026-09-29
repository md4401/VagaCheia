// Log de auditoria: quem fez o quê em ações sensíveis (dinheiro, dado de
// cliente). Nunca deve derrubar a ação principal — é só um registro.
import type { DbOrTx } from "@/db";
import { auditLog } from "@/db/schema";

export type AuditAction =
  | "customer.anonymized"
  | "service.price_changed"
  | "subscription.cancelled"
  | "barber.deactivated"
  | "campaign.force_closed";

export async function logAudit(
  db: DbOrTx,
  input: {
    organizationId: string;
    userId: string | null;
    action: AuditAction;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  try {
    await db.insert(auditLog).values({
      organizationId: input.organizationId,
      userId: input.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
    });
  } catch (err) {
    console.error("[audit] falha ao registrar:", err);
  }
}
