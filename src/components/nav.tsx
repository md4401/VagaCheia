"use client";

import {
  BarChart3,
  CalendarDays,
  Clock,
  CreditCard,
  LayoutDashboard,
  Megaphone,
  Scissors,
  Settings,
  Smartphone,
  Tag,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const ownerItems = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/app/campaigns", label: "Campanhas", icon: Megaphone },
  { href: "/app/waitlist", label: "Lista de espera", icon: Clock },
  { href: "/app/customers", label: "Clientes", icon: Users },
  { href: "/app/reports", label: "Relatórios", icon: BarChart3 },
  { href: "/app/barbers", label: "Barbeiros", icon: Scissors },
  { href: "/app/services", label: "Serviços", icon: Tag },
  { href: "/app/billing", label: "Assinatura", icon: CreditCard },
  { href: "/app/settings", label: "Configurações", icon: Settings },
];
const myAgenda = { href: "/app/me", label: "Minha agenda", icon: UserRound };
const devInbox = { href: "/dev/inbox", label: "WhatsApp (simulador)", icon: Smartphone };

export function Nav({ role, hasBarber, showDevInbox }: { role: "owner" | "barber"; hasBarber: boolean; showDevInbox: boolean }) {
  const pathname = usePathname();
  const items = role === "barber" ? [myAgenda] : hasBarber ? [ownerItems[0], myAgenda, ...ownerItems.slice(1)] : ownerItems;
  const all = showDevInbox ? [...items, devInbox] : items;
  return (
    <div className="relative">
      <nav className="flex gap-1 overflow-x-auto px-3 lg:flex-col lg:overflow-visible">
        {all.map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? pathname === "/app" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-950 lg:hidden" />
    </div>
  );
}
