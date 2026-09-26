import { db } from "@/db";
import { isUuid } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { exportCustomerData } from "@/modules/customers/privacy";

export async function GET(_req: Request, ctx: RouteContext<"/app/customers/[id]/export">) {
  const { org } = await requireOwner();
  const { id } = await ctx.params;
  const data = isUuid(id) ? await exportCustomerData(db, org.id, id) : null;
  if (!data) return new Response("Não encontrado", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cliente-${id}.json"`,
    },
  });
}
