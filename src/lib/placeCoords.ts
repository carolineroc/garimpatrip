// R2e: guarda as coordenadas do lugar escolhido na lista de sugestões.
// Assim "Ilha Grande, Rio de Janeiro" não vira "Ilha Grande, Piauí" na hora de buscar
// hotéis, passeios e restaurantes. Fica no navegador (localStorage), só os 50 últimos.
const KEY = "garimpatrip:placeCoords";
const MAX = 50;

type Mapa = Record<string, { lat: number; lon: number; t: number }>;

function chave(label: string): string {
  return label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function lerMapa(): Mapa {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) || "{}") as Mapa;
  } catch {
    return {};
  }
}

export function rememberPlace(label: string, lat?: number, lon?: number): void {
  if (typeof window === "undefined" || !label) return;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  try {
    const mapa = lerMapa();
    mapa[chave(label)] = { lat, lon, t: Date.now() };
    const ordem = Object.entries(mapa).sort((a, b) => b[1].t - a[1].t).slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(ordem)));
  } catch {}
}

export function coordsFor(label: string): { lat: number; lon: number } | null {
  if (typeof window === "undefined" || !label) return null;
  const hit = lerMapa()[chave(label)];
  return hit ? { lat: hit.lat, lon: hit.lon } : null;
}
