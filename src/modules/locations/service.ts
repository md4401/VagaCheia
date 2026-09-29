// Multi-unidade: locations é opcional. Organização com 0 ou 1 unidade
// funciona exatamente como antes — barbers/services com location_id nulo
// valem pra organização inteira.
import { asc, eq } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { locations } from "@/db/schema";

export async function listLocations(db: DbOrTx, organizationId: string) {
  return db.select().from(locations).where(eq(locations.organizationId, organizationId)).orderBy(asc(locations.name));
}

export async function hasMultipleLocations(db: DbOrTx, organizationId: string) {
  return (await listLocations(db, organizationId)).length > 1;
}
