"use client";

import { Printer } from "lucide-react";

/** Imprime a página atual (usa @media print em globals.css para esconder navegação/forms). */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
      title="Imprimir ou exportar a agenda do dia em PDF"
    >
      <Printer className="size-4" /> Imprimir
    </button>
  );
}
