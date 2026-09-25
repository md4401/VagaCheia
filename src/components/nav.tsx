"use client";

import { CalendarDays, Clock, LayoutDashboard, Megaphone, Scissors, Settings, Smartphone, Tag, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const items = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/app/campaigns", label: "Campanhas", icon: Megaphone },
  { href: "/app/waitlist", label: "Lista de espera", icon: Clock },
  { href: "/app/customers", label: "Clientes", icon: Users },
  { href: "/app/barbers", label: "Barbeiros", icon: Scissors },
  { href: "/app/services", label: "Serviços", icon: Tag },
  { href: "/app/settings", label: "Configurações", icon: Settings },
];

export function Nav({ showDevInbox }: { showDevInbox: boolean }) {
  const pathname = usePathname();
  const all = showDevInbox ? [...items, { href: "/dev/inbox", label: "WhatsApp (simulador)", icon: Smartphone }] : items;
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 lg:flex-col lg:overflow-visible">
      {all.map(({ href, label, icon: Icon }) => {
        const active = href === "/app" ? pathname === "/app" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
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
  );
}
