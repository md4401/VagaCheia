// Pacote pré-pago de cortes: o dono vende N cortes de uma vez (cobrança fora
// do app, como qualquer atendimento avulso hoje) e o sistema só controla o
// saldo de uso. Não é livro-caixa: não altera price_cents de atendimentos,
// então não tenta resolver reconhecimento de receita — isso fica com o dono.
import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { customerPackages } from "@/db/schema";

export async function sellPackage(
  db: DbOrTx,
  organizationId: string,
  input: { customerId: string; totalCuts: number; priceCents: number; expiresAt: Date | null },
) {
  const [pkg] = await db.insert(customerPackages).values({ organizationId, ...input }).returning();
  return pkg;
}

/** Pacote ativo mais antigo (consumo em ordem de compra) com saldo e ainda válido. */
async function findActivePackage(tx: DbOrTx, customerId: string, now: Date) {
  const [pkg] = await tx
    .select()
    .from(customerPackages)
    .where(
      and(
        eq(customerPackages.customerId, customerId),
        sql`${customerPackages.usedCuts} < ${customerPackages.totalCuts}`,
        or(isNull(customerPackages.expiresAt), gt(customerPackages.expiresAt, now)),
      ),
    )
    .orderBy(asc(customerPackages.purchasedAt))
    .for("update")
    .limit(1);
  return pkg ?? null;
}

/** Desconta 1 corte do pacote ativo do cliente, se houver. Retorna o pacote atualizado ou null. */
export async function consumePackageCredit(db: Db, customerId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const pkg = await findActivePackage(tx, customerId, now);
    if (!pkg) return null;
    const [updated] = await tx
      .update(customerPackages)
      .set({ usedCuts: pkg.usedCuts + 1 })
      .where(eq(customerPackages.id, pkg.id))
      .returning();
    return updated;
  });
}

export async function packageSummary(db: Db, customerId: string, now = new Date()) {
  const rows = await db
    .select()
    .from(customerPackages)
    .where(eq(customerPackages.customerId, customerId))
    .orderBy(asc(customerPackages.purchasedAt));
  const active = rows.find((p) => p.usedCuts < p.totalCuts && (!p.expiresAt || p.expiresAt > now));
  return { active: active ?? null, history: rows };
}
