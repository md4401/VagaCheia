import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { customers } from "@/db/schema";
import { normalizePhone } from "@/lib/format";

export type ParsedLine = { name: string; phone: string } | { error: string; line: string };

/** Aceita "Nome, telefone", "Nome;telefone" ou "Nome<TAB>telefone" (colado de planilha/CSV). */
export function parseCustomerList(text: string): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^nome[,;\t]/i.test(l)) // cabeçalho
    .map((line) => {
      const parts = line.split(/[,;\t]/).map((p) => p.trim()).filter(Boolean);
      const phonePart = parts.find((p) => normalizePhone(p));
      const phone = phonePart ? normalizePhone(phonePart) : null;
      const name = parts.filter((p) => p !== phonePart).join(" ").trim();
      if (!phone || !name) return { error: "linha inválida", line };
      return { name, phone };
    });
}

export async function importCustomers(db: Db, organizationId: string, text: string, optedIn: boolean) {
  const parsed = parseCustomerList(text);
  const valid = parsed.filter((p): p is { name: string; phone: string } => "phone" in p);
  let inserted = 0;
  if (valid.length) {
    const rows = await db
      .insert(customers)
      .values(
        valid.map((v) => ({
          organizationId,
          name: v.name,
          phone: v.phone,
          optedIn,
          optedInAt: optedIn ? new Date() : null,
        })),
      )
      .onConflictDoUpdate({
        target: [customers.organizationId, customers.phone],
        // Não reativa quem pediu para sair.
        set: { name: sql`excluded.name` },
      })
      .returning({ id: customers.id });
    inserted = rows.length;
  }
  return { imported: inserted, invalid: parsed.length - valid.length };
}
