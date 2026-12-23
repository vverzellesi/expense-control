/**
 * Lê e apaga um parâmetro do endereço. Assim, /recurring?editar=<id> abre o formulário uma
 * vez só, mesmo que a lista seja buscada de novo.
 */
export function takeParam(name: string): string | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get(name);
  if (value !== null) {
    url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
  }
  return value;
}
