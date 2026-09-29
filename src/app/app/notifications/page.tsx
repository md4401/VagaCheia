import { Bell, Calendar, UserX } from "lucide-react";
import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { Card, Empty, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { formatDayLabel, formatTime } from "@/lib/time";
import { requireUser } from "@/modules/auth/session";
import { listNotifications, notificationHref, notificationMessage } from "@/modules/notifications/service";
import { markNotificationsSeenAction } from "./actions";

const ICONS: Record<string, typeof Bell> = {
  "slot.filled": Calendar,
  "appointment.cancelled": Calendar,
  "customer.opted_out": UserX,
};

export default async function NotificationsPage() {
  const { user, org } = await requireUser();
  const now = new Date();
  const rows = await listNotifications(db, org.id, user.barberId);
  const seenAt = user.notificationsSeenAt;

  return (
    <>
      <PageHeader
        title="Notificações"
        description="Atividade recente da barbearia — vagas preenchidas, cancelamentos e opt-outs."
        action={
          rows.length > 0 ? (
            <form action={markNotificationsSeenAction}>
              <SubmitButton size="sm" variant="secondary" pendingText="Marcando…">Marcar tudo como lido</SubmitButton>
            </form>
          ) : undefined
        }
      />
      <Card className="max-w-2xl">
        {rows.length === 0 ? (
          <Empty>Nenhuma notificação ainda. Quando uma vaga for preenchida ou um cliente cancelar, aparece aqui.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const Icon = ICONS[r.type] ?? Bell;
              const unread = !seenAt || r.created_at > seenAt;
              const when = r.slot_starts_at ?? r.appt_starts_at;
              return (
                <li key={r.id} className={unread ? "bg-blue-50/50" : undefined}>
                  <Link href={notificationHref(r)} className="flex items-start gap-3 px-4 py-3 text-sm hover:bg-slate-50 sm:px-5">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={unread ? "font-medium text-slate-900" : "text-slate-700"}>{notificationMessage(r)}</span>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {when && `${formatDayLabel(when, org.timezone, now)}, ${formatTime(when, org.timezone)} · `}
                        {formatDayLabel(r.created_at, org.timezone, now)}
                      </p>
                    </span>
                    {unread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" aria-label="Não lida" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
