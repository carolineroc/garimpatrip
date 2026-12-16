// R2e: origem pela localização (IP). Chama /api/geo/origin uma vez por página.
// Devolve algo como "Recife (REC)" ou null (aí o site fica com São Paulo).
let pedido: Promise<string | null> | null = null;

export function getVisitorOrigin(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!pedido) {
    pedido = fetch("/api/geo/origin")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && typeof j.origin === "string" ? j.origin : null))
      .catch(() => null);
  }
  return pedido;
}
