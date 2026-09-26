"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./ui";

type Props = ComponentProps<typeof Button> & {
  /** Texto mostrado enquanto o formulário é enviado. */
  pendingText?: string;
  /** Se definido, pede confirmação antes de enviar (ações destrutivas). */
  confirm?: string;
};

/**
 * Botão de envio de formulário: desabilita durante o envio (evita clique duplo)
 * e, opcionalmente, pede confirmação antes de ações destrutivas.
 */
export function SubmitButton({ pendingText, confirm, children, disabled, onClick, ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
        onClick?.(event);
      }}
      {...props}
    >
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}

/** Versão "link" (texto clicável) para ações em linha, como "Cancelar". */
export function SubmitLink({
  pendingText,
  confirm,
  children,
  className,
  title,
}: {
  pendingText?: string;
  confirm?: string;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      title={title}
      disabled={pending}
      aria-busy={pending}
      className={`${className ?? ""} disabled:opacity-50`}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
