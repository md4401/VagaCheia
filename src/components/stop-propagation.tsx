"use client";

import type { ReactNode } from "react";

/**
 * Impede que o clique "borbulhe" até um <summary> ancestral (evitando abrir/fechar
 * o <details> junto com o clique num botão de ação dentro dele). Precisa ser um
 * Client Component: um Server Component não pode passar um onClick para um filho.
 */
export function StopPropagation({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span onClick={(e) => e.stopPropagation()} className={className}>
      {children}
    </span>
  );
}
