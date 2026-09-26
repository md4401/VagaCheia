import { LogOut, Scissors, UserCog } from "lucide-react";
import Link from "next/link";
import { logout } from "@/app/(auth)/actions";
import { AnalyticsIdentify } from "@/components/analytics-identify";
import { Nav } from "@/components/nav";
import { devInboxEnabled } from "@/lib/dev";
import { db } from "@/db";
import { requireUser } from "@/modules/auth/session";
import { isEntitled, trialDaysLeft } from "@/modules/billing/plans";
import { getSubscription } from "@/modules/billing/service";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, org } = await requireUser();
  const sub = await getSubscription(db, org.id);
  const now = new Date();
  const paused = !isEntitled(sub, now);
  const trialLeft = sub && sub.status !== "active" && sub.trialEndsAt > now ? trialDaysLeft(sub, now) : null;
  return (
    <div className="min-h-screen lg:flex">
      <AnalyticsIdentify userId={user.id} role={user.role} orgId={org.id} orgName={org.name} />
      <aside className="flex flex-col bg-slate-950 py-4 lg:fixed lg:inset-y-0 lg:w-60 lg:py-6">
        <div className="mb-4 flex items-center justify-between gap-2 px-6 text-lg font-semibold text-white lg:mb-8">
          <div className="flex items-center gap-2">
            <Scissors className="size-5" /> VagaCheia
          </div>
          <div className="lg:hidden flex items-center gap-2">
            <Link href="/app/account" className="text-slate-400 hover:text-white" aria-label="Minha conta">
              <UserCog className="size-4" />
            </Link>
            <form action={logout} className="inline">
              <button className="text-slate-400 hover:text-white" aria-label="Sair">
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
        <div className="lg:hidden px-6 pb-4 border-b border-white/10 truncate text-xs text-slate-400">
          {org.name}
        </div>
        <Nav role={user.role} hasBarber={Boolean(user.barberId)} showDevInbox={devInboxEnabled()} />
        <div className="mt-auto hidden border-t border-white/10 px-6 pt-4 lg:block">
          <p className="truncate text-sm font-medium text-white">{org.name}</p>
          <p className="truncate text-xs text-slate-400">{user.name}{user.role === "barber" ? " · Barbeiro" : ""}</p>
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
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:ml-60 lg:py-8">
        {user.role === "owner" && (paused || (trialLeft !== null && trialLeft <= 7)) && (
          <Link
            href="/app/billing"
            className={`mb-6 block rounded-lg px-4 py-3 text-sm ${paused ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
          >
            {paused
              ? "Seu teste terminou e as campanhas estão pausadas. Escolha um plano para voltar a recuperar horários →"
              : `Faltam ${trialLeft} dias de teste grátis. Escolha um plano para não pausar as campanhas →`}
          </Link>
        )}
        {children}
      </main>
    </div>
  );
}
