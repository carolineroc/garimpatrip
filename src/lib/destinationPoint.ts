import "server-only";
// R2e: coordenadas do lugar que a pessoa escolheu na lista.
// A rota /api/discover/search guarda aqui e as buscas (hotéis, passeios, restaurantes,
// barcos) usam estas coordenadas em vez de procurar o nome de novo.
// Cada pesquisa tem as suas: uma pesquisa não enxerga a de outra pessoa.
import { AsyncLocalStorage } from "node:async_hooks";

export interface DestinationPoint {
  lat: number;
  lon: number;
  label: string;
}

const store = new AsyncLocalStorage<DestinationPoint | null>();

export function withDestinationPoint<T>(point: DestinationPoint | null, fn: () => Promise<T>): Promise<T> {
  return store.run(point, fn);
}

export function currentDestinationPoint(): DestinationPoint | null {
  return store.getStore() ?? null;
}

export function parsePoint(lat: string | null, lon: string | null, label: string): DestinationPoint | null {
  if (lat == null || lon == null || lat === "" || lon === "") return null;
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return null;
  return { lat: la, lon: lo, label };
}
