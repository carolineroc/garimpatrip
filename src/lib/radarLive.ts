import "server-only";
// R7: consultas do Radar feitas na hora (pelo servidor, com cota e cache).
//   - destinos mais baratos saindo de uma cidade (prices_for_dates só com a origem);
//   - menor tarifa de cada mês de uma rota (grouped_prices, group_by=month).
// Os preços vêm do cache da Aviasales (buscas recentes de outras pessoas), por isso
// o site mostra a data da viagem e manda para a compra, onde o preço é confirmado.
import { apiFetch, apiJson } from "@/lib/apiGate";
import {
  buildCheapDeals, buildMonthPrices,
  type CheapDeal, type MonthPrice, type PlaceInfo, type TpPrice,
} from "@/lib/radar";
import {
  TRAVELPAYOUTS_CITIES_PT_URL, TRAVELPAYOUTS_COUNTRIES_PT_URL,
  TRAVELPAYOUTS_GROUPED_PRICES_URL, TRAVELPAYOUTS_PRICES_FOR_DATES_URL,
} from "@/lib/thirdPartyUrls/externalUrls";

const SIX_HOURS = 6 * 3600;

function token(): string | null {
  return process.env.TRAVELPAYOUTS_TOKEN || process.env.TRAVELPAYOUTS_API_KEY || null;
}
function marker(): string {
  return process.env.TRAVELPAYOUTS_MARKER || "596330";
}

export class RadarConfigError extends Error {}

// Nomes das cidades e países em português. Os arquivos têm ~2 MB, então não vão para o
// cache do Next (limite de 2 MB): ficam na memória do servidor enquanto ele estiver ligado.
let placesPromise: Promise<Map<string, PlaceInfo>> | null = null;

async function loadPlaces(): Promise<Map<string, PlaceInfo>> {
  const [citiesRes, countriesRes] = await Promise.all([
    apiFetch(TRAVELPAYOUTS_CITIES_PT_URL, { cache: "no-store" }, { timeoutMs: 15000 }),
    apiFetch(TRAVELPAYOUTS_COUNTRIES_PT_URL, { cache: "no-store" }, { timeoutMs: 15000 }),
  ]);
  if (!citiesRes.ok || !countriesRes.ok) throw new Error("listas de cidades indisponíveis");
  const cities = (await citiesRes.json()) as { code: string; name?: string; country_code?: string; name_translations?: { en?: string } }[];
  const countries = (await countriesRes.json()) as { code: string; name?: string }[];
  const countryName = new Map(countries.map((c) => [c.code, c.name ?? c.code]));
  const map = new Map<string, PlaceInfo>();
  for (const c of cities) {
    if (!c.code) continue;
    const cc = c.country_code ?? null;
    map.set(c.code, {
      name: c.name || c.name_translations?.en || c.code,
      countryCode: cc,
      countryName: cc ? countryName.get(cc) ?? cc : null,
    });
  }
  return map;
}

export function getPlaces(): Promise<Map<string, PlaceInfo>> {
  if (!placesPromise) {
    placesPromise = loadPlaces().catch((err) => {
      placesPromise = null; // tenta de novo na próxima vez
      throw err;
    });
  }
  return placesPromise;
}

/** Destinos mais baratos (ida e volta quando houver) saindo de `origin`. */
export async function cheapestFrom(origin: string): Promise<CheapDeal[]> {
  const t = token();
  if (!t) throw new RadarConfigError("TRAVELPAYOUTS_TOKEN não configurado");
  const params = new URLSearchParams({
    origin, unique: "true", sorting: "price", one_way: "false",
    direct: "false", currency: "brl", limit: "60",
  });
  const [data, places] = await Promise.all([
    apiJson<{ data?: TpPrice[] }>(`${TRAVELPAYOUTS_PRICES_FOR_DATES_URL}?${params}`,
      { headers: { "X-Access-Token": t }, next: { revalidate: SIX_HOURS } }, { timeoutMs: 10000 }),
    getPlaces().catch(() => new Map<string, PlaceInfo>()),
  ]);
  return buildCheapDeals(data.data ?? [], places, origin, marker());
}

/** Menor tarifa de cada mês da rota, do mês atual em diante. */
export async function monthsFor(origin: string, destination: string): Promise<MonthPrice[]> {
  const t = token();
  if (!t) throw new RadarConfigError("TRAVELPAYOUTS_TOKEN não configurado");
  const params = new URLSearchParams({ origin, destination, group_by: "month", currency: "brl" });
  const data = await apiJson<{ data?: Record<string, TpPrice> }>(
    `${TRAVELPAYOUTS_GROUPED_PRICES_URL}?${params}`,
    { headers: { "X-Access-Token": t }, next: { revalidate: SIX_HOURS } },
    { timeoutMs: 10000, destination },
  );
  return buildMonthPrices(data.data, origin, destination, marker());
}

/** Nome em português de uma sigla (ou a própria sigla). */
export async function placeName(code: string): Promise<string> {
  try {
    return (await getPlaces()).get(code)?.name ?? code;
  } catch {
    return code;
  }
}
