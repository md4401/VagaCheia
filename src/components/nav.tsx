"use client";

import {
  BarChart3,
  Bell,
  CalendarDays,
  Clock,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Scissors,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Tag,
  UserCog,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "./ui";

const ownerItems = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/app/campaigns", label: "Campanhas", icon: Megaphone },
  { href: "/app/waitlist", label: "Lista de espera", icon: Clock },
  { href: "/app/customers", label: "Clientes", icon: Users },
  { href: "/app/reactivation", label: "Reativação", icon: Send },
  { href: "/app/reports", label: "Relatórios", icon: BarChart3 },
  { href: "/app/barbers", label: "Barbeiros", icon: Scissors },
  { href: "/app/services", label: "Serviços", icon: Tag },
  { href: "/app/billing", label: "Assinatura", icon: CreditCard },
  { href: "/app/settings", label: "Configurações", icon: Settings },
  { href: "/app/audit", label: "Auditoria", icon: ShieldCheck },
];
const myAgenda = { href: "/app/me", label: "Minha agenda", icon: UserRound };
const notifications = { href: "/app/notifications", label: "Notificações", icon: Bell };
const devInbox = { href: "/dev/inbox", label: "WhatsApp (simulador)", icon: Smartphone };

type NavProps = { role: "owner" | "barber"; hasBarber: boolean; showDevInbox: boolean; unreadCount?: number };

function useNavItems({ role, hasBarber, showDevInbox }: NavProps) {
  const items = role === "barber" ? [myAgenda, notifications] : hasBarber ? [ownerItems[0], myAgenda, notifications, ...ownerItems.slice(1)] : [ownerItems[0], notifications, ...ownerItems.slice(1)];
  return showDevInbox ? [...items, devInbox] : items;
}

function useActive(href: string) {
  const pathname = usePathname();
  return href === "/app" ? pathname === "/app" : pathname.startsWith(href);
}

function badgeFor(href: string, unreadCount: number) {
  return href === "/app/notifications" && unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null;
}

/** Barra lateral completa — desktop (lg+). */
export function Nav(props: NavProps) {
  const items = useNavItems(props);
  return (
    <nav className="flex flex-col gap-1 px-3">
      {items.map(({ href, label, icon: Icon }) => (
        <NavLink key={href} href={href} label={label} icon={Icon} badge={badgeFor(href, props.unreadCount ?? 0)} />
      ))}
    </nav>
  );
}

function NavLink({ href, label, icon: Icon, badge }: { href: string; label: string; icon: typeof LayoutDashboard; badge?: string | null }) {
  const active = useActive(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
        active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {label}
      {badge && <span className="ml-auto rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{badge}</span>}
    </Link>
  );
}

/** Rail de ícones — tablet (md a lg). Compacto, sem rótulos, com título para acessibilidade. */
export function NavRail(props: NavProps) {
  const items = useNavItems(props);
  return (
    <nav className="flex flex-col items-center gap-1 px-2">
      {items.map(({ href, label, icon: Icon }) => (
        <RailLink key={href} href={href} label={label} icon={Icon} badge={badgeFor(href, props.unreadCount ?? 0)} />
      ))}
    </nav>
  );
}

function RailLink({ href, label, icon: Icon, badge }: { href: string; label: string; icon: typeof LayoutDashboard; badge?: string | null }) {
  const active = useActive(href);
  return (
    <Link
      href={href}
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex size-11 items-center justify-center rounded-lg transition-colors",
        active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white",
      )}
    >
      <Icon className="size-5" />
      {badge && (
        <span className="absolute right-1.5 top-1.5 flex size-3.5 items-center justify-center rounded-full bg-blue-600 text-[8px] font-semibold text-white">
          {badge}
        </span>
      )}
    </Link>
  );
}

/** Cabeçalho + menu gaveta — celular (abaixo de md). */
export function MobileNav(
  props: NavProps & {
    orgName: string;
    userName: string;
    userPhotoUrl: string | null;
    roleLabel: string;
    logoutAction: () => void | Promise<void>;
  },
) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const items = useNavItems(props);

  // Fecha a gaveta ao navegar (ajuste de estado durante a renderização, sem efeito).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between bg-slate-950 px-4 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          className="-ml-2 flex size-10 items-center justify-center text-slate-300 hover:text-white"
        >
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Scissors className="size-4" /> VagaCheia
        </div>
        <Link href="/app/account" aria-label="Minha conta" className="-mr-2 flex size-10 items-center justify-center text-slate-300 hover:text-white">
          {props.userPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={props.userPhotoUrl} alt="" className="size-6 rounded-full object-cover" />
          ) : (
            <UserCog className="size-5" />
          )}
        </Link>
      </header>

      <div
        className={cn(
          "fixed inset-0 z-40 bg-slate-950/50 transition-opacity md:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setOpen(false)}
        aria-hidden
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-slate-950 py-4 shadow-xl transition-transform duration-200 ease-out md:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        role="dialog"
        aria-modal="true"
        aria-label="Menu de navegação"
      >
        <div className="mb-2 flex items-center justify-between px-5 text-lg font-semibold text-white">
          <div className="flex items-center gap-2">
            <Scissors className="size-5" /> VagaCheia
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Fechar menu" className="flex size-9 items-center justify-center text-slate-400 hover:text-white">
            <X className="size-5" />
          </button>
        </div>
        <div className="truncate border-b border-white/10 px-5 pb-4 text-xs text-slate-400">{props.orgName}</div>

        <nav className="mt-2 flex flex-1 flex-col gap-1 overflow-y-auto px-3">
          {items.map(({ href, label, icon: Icon }) => (
            <NavLink key={href} href={href} label={label} icon={Icon} badge={badgeFor(href, props.unreadCount ?? 0)} />
          ))}
        </nav>

        <div className="border-t border-white/10 px-5 pt-4">
          <div className="flex items-center gap-2">
            {props.userPhotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={props.userPhotoUrl} alt="" className="size-7 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-medium text-white">
                {props.userName.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{props.userName}</p>
              <p className="truncate text-xs text-slate-400">{props.roleLabel}</p>
            </div>
          </div>
          <Link href="/app/account" className="mt-3 flex items-center gap-2 py-1 text-xs text-slate-400 hover:text-white">
            <UserCog className="size-3.5" /> Minha conta
          </Link>
          <form action={props.logoutAction}>
            <button className="mt-1 flex items-center gap-2 py-1 text-xs text-slate-400 hover:text-white">
              <LogOut className="size-3.5" /> Sair
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
