import { LogOut, Scissors } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { Nav } from "@/components/nav";
import { devInboxEnabled } from "@/lib/dev";
import { requireUser } from "@/modules/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, org } = await requireUser();
  return (
    <div className="min-h-screen lg:flex">
      <aside className="flex flex-col bg-slate-950 py-4 lg:fixed lg:inset-y-0 lg:w-60 lg:py-6">
        <div className="mb-4 flex items-center gap-2 px-6 text-lg font-semibold text-white lg:mb-8">
          <Scissors className="size-5" /> VagaCheia
        </div>
        <Nav showDevInbox={devInboxEnabled()} />
        <div className="mt-auto hidden border-t border-white/10 px-6 pt-4 lg:block">
          <p className="truncate text-sm font-medium text-white">{org.name}</p>
          <p className="truncate text-xs text-slate-400">{user.name}</p>
          <form action={logout}>
            <button className="mt-3 flex items-center gap-2 text-xs text-slate-400 hover:text-white">
              <LogOut className="size-3.5" /> Sair
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:ml-60 lg:py-8">{children}</main>
    </div>
  );
}
