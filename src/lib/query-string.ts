/** Monta a query string de uma página com filtros, preservando os já ativos e
 * aplicando `overrides` (string vazia remove a chave). Usado para paginação e
 * links de filtro que precisam manter o restante da URL intacto. */
export function buildQueryString(current: Record<string, string>, overrides: Record<string, string>) {
  const params = new URLSearchParams(current);
  for (const [key, value] of Object.entries(overrides)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const str = params.toString();
  return str ? `?${str}` : "";
}
