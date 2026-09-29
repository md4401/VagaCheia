import { Scissors } from "lucide-react";
import Link from "next/link";

const columns = [
  {
    title: "Produto",
    links: [
      { href: "#como-funciona", label: "Como funciona" },
      { href: "#recursos", label: "Recursos" },
      { href: "#precos", label: "Preços" },
      { href: "#perguntas", label: "Perguntas" },
    ],
  },
  {
    title: "Conta",
    links: [
      { href: "/signup", label: "Criar conta" },
      { href: "/login", label: "Entrar" },
    ],
  },
];

export function LandingFooter({ salesWhatsapp }: { salesWhatsapp?: string }) {
  return (
    <footer className="bg-ink pt-16 pb-10">
      <div className="mx-auto max-w-6xl px-5 sm:px-6">
        <div className="flex flex-col gap-10 border-b border-paper/10 pb-12 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <span className="flex items-center gap-2 font-display text-lg italic text-paper">
              <Scissors className="size-5 not-italic" /> VagaCheia
            </span>
            <p className="mt-3 text-sm leading-relaxed text-paper/50">
              WhatsApp que enche a agenda da sua barbearia — vaga que abre, vaga que volta a ser faturamento.
            </p>
            {salesWhatsapp && (
              <a href={`https://wa.me/${salesWhatsapp}`} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm font-medium text-whats-green hover:underline">
                Falar no WhatsApp →
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-12 sm:gap-16">
            {columns.map((col) => (
              <div key={col.title}>
                <p className="text-xs font-semibold tracking-widest text-paper/40 uppercase">{col.title}</p>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-sm text-paper/70 hover:text-paper">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-8 text-xs text-paper/40">
          © {new Date().getFullYear()} VagaCheia. Feito para barbearias brasileiras.
        </p>
      </div>
    </footer>
  );
}
