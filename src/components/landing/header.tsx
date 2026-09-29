"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Menu, Scissors, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#recursos", label: "Recursos" },
  { href: "#precos", label: "Preços" },
  { href: "#perguntas", label: "Perguntas" },
];

export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        scrolled || open ? "bg-paper/90 shadow-sm backdrop-blur-md" : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-6 lg:h-20">
        <Link
          href="/"
          className={`flex items-center gap-2 font-display text-lg italic transition-colors sm:text-xl ${
            scrolled || open ? "text-ink" : "text-paper"
          }`}
        >
          <Scissors className="size-5 shrink-0 not-italic" /> VagaCheia
        </Link>

        <nav className="hidden items-center gap-5 md:flex lg:gap-8">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={`text-sm font-medium whitespace-nowrap transition-colors ${
                scrolled ? "text-landing-text hover:text-ink" : "text-paper/80 hover:text-paper"
              }`}
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex lg:gap-3">
          <Link
            href="/login"
            className={`text-sm font-medium whitespace-nowrap transition-colors ${
              scrolled ? "text-landing-text hover:text-ink" : "text-paper/80 hover:text-paper"
            }`}
          >
            Entrar
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-blue px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-paper shadow-sm transition-transform hover:scale-105 lg:px-5"
          >
            Testar grátis
          </Link>
        </div>

        <button
          type="button"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          onClick={() => setOpen((v) => !v)}
          className={`-mr-2 flex size-10 items-center justify-center rounded-lg md:hidden ${scrolled || open ? "text-ink" : "text-paper"}`}
        >
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden bg-paper md:hidden"
          >
            <nav className="flex flex-col gap-1 px-5 pb-6">
              {LINKS.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-3 text-base font-medium text-landing-text hover:bg-ink/5 hover:text-ink"
                >
                  {l.label}
                </a>
              ))}
              <div className="mt-3 flex flex-col gap-2 border-t border-ink/10 pt-4">
                <Link
                  href="/login"
                  className="rounded-lg px-3 py-3 text-center text-base font-medium text-landing-text hover:bg-ink/5"
                >
                  Entrar
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full bg-blue px-5 py-3 text-center text-base font-semibold text-paper"
                >
                  Testar 30 dias grátis
                </Link>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
