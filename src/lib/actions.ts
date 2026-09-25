import { redirect } from "next/navigation";
import { DomainError } from "@/modules/appointments/service";

/** Converte erro de domínio em redirect com ?error=, para formulários sem JS. */
export function redirectWithError(path: string, err: unknown): never {
  if (err instanceof DomainError) {
    const sep = path.includes("?") ? "&" : "?";
    redirect(`${path}${sep}error=${encodeURIComponent(err.message)}`);
  }
  throw err;
}

export function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}
