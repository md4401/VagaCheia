import { LogOut, Scissors, UserCog } from "lucide-react";
import Link from "next/link";
import { logout, resendVerificationAction } from "@/app/(auth)/actions";
import { AnalyticsIdentify } from "@/components/analytics-identify";
import { MobileNav, Nav, NavRail } from "@/components/nav";
import { SubmitLink } from "@/components/submit-button";
import { devInboxEnabled } from "@/lib/dev";
import { db } from "@/db";
import { requireUser } from "@/modules/auth/session";
import { isEntitled, trialDaysLeft } from "@/modules/billing/plans";
import { getSubscription } from "@/modules/billing/service";
import { whatsappLooksBroken } from "@/modules/messaging/health";
import { unreadNotificationCount } from "@/modules/notifications/service";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, org } = await requireUser();
  const sub = await getSubscription(db, org.id);
  const now = new Date();
  const paused = !isEntitled(sub, now);
  const trialLeft = sub && sub.status !== "active" && sub.trialEndsAt > now ? trialDaysLeft(sub, now) : null;
  const unreadCount = await unreadNotificationCount(db, org.id, user.barberId, user.notificationsSeenAt);
  const showUnverifiedBanner = user.role === "owner" && !user.emailVerifiedAt;
  const showWhatsAppBanner = user.role === "owner" && (await whatsappLooksBroken(db, org.id));
  const navProps = { role: user.role, hasBarber: Boolean(user.barberId), showDevInbox: devInboxEnabled(), unreadCount };
  const roleLabel = user.role === "barber" ? "Barbeiro" : "Dono(a)";

  return (
    <div className="min-h-screen bg-[#f6f7f9]">
      <AnalyticsIdentify userId={user.id} role={user.role} orgId={org.id} orgName={org.name} />

      {/* Celular: topbar + gaveta */}
      <MobileNav {...navProps} orgName={org.name} userName={user.name} userPhotoUrl={user.photoUrl} roleLabel={roleLabel} logoutAction={logout} />

      {/* Tablet: rail de ícones fixo */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-16 flex-col items-center gap-4 bg-slate-950 py-4 md:flex lg:hidden">
        <Link href="/app" aria-label="VagaCheia" className="flex size-11 items-center justify-center text-white">
          <Scissors className="size-5" />
        </Link>
        <NavRail {...navProps} />
        <div className="mt-auto flex flex-col items-center gap-1 border-t border-white/10 pt-3">
          <Link href="/app/account" title="Minha conta" aria-label="Minha conta" className="flex size-11 items-center justify-center text-slate-400 hover:text-white">
            <UserCog className="size-5" />
          </Link>
          <form action={logout}>
            <button title="Sair" aria-label="Sair" className="flex size-11 items-center justify-center text-slate-400 hover:text-white">
              <LogOut className="size-5" />
            </button>
          </form>
        </div>
      </aside>

      {/* PC: barra lateral completa */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col bg-slate-950 py-6 lg:flex">
        <div className="mb-8 flex items-center gap-2 px-6 text-lg font-semibold text-white">
          <Scissors className="size-5" /> VagaCheia
        </div>
        <Nav {...navProps} />
        <div className="mt-auto border-t border-white/10 px-6 pt-4">
          <div className="flex items-center gap-2">
            {user.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.photoUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-medium text-white">
                {user.name.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{org.name}</p>
              <p className="truncate text-xs text-slate-400">{user.name} · {roleLabel}</p>
            </div>
          </div>
          <Link href="/app/account" className="mt-3 flex items-center gap-2 text-xs text-slate-400 hover:text-white">
            <UserCog className="size-3.5" /> Minha conta
          </Link>
          <form action={logout}>
            <button className="mt-2 flex items-center gap-2 text-xs text-slate-400 hover:text-white">
              <LogOut className="size-3.5" /> Sair
            </button>
          </form>
        </div>
      </aside>

      <main className="min-w-0 px-4 pb-6 pt-20 sm:px-8 sm:pb-8 md:ml-16 md:pt-8 lg:ml-60">
        {user.role === "owner" && (paused || (trialLeft !== null && trialLeft <= 7)) && (
          <Link
            href="/app/billing"
            className={`mb-4 block rounded-lg px-4 py-3 text-sm ${paused ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
          >
            {paused
              ? "Seu teste terminou e as campanhas estão pausadas. Escolha um plano para voltar a recuperar horários →"
              : `Faltam ${trialLeft} dias de teste grátis. Escolha um plano para não pausar as campanhas →`}
          </Link>
        )}
        {showWhatsAppBanner && (
          <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            As últimas mensagens de WhatsApp não saíram. Confira a conexão em{" "}
            <Link href="/app/settings#integracoes" className="underline">Configurações</Link>.
          </p>
        )}
        {showUnverifiedBanner && (
          <div className="mb-4 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
            Confirme seu e-mail ({user.email}) para garantir que avisos importantes cheguem até você.{" "}
            <form action={resendVerificationAction} className="inline">
              <SubmitLink pendingText="Enviando…" className="font-medium underline">Reenviar confirmação</SubmitLink>
            </form>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
