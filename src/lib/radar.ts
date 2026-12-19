// Cálculos do Radar de Preços a partir do histórico gravado pelo robô diário.
import type { CalendarDay, PriceRecord } from '@/types';

export interface RadarStats {
  todayMin: number | null;
  avg30d: number | null;
  min2y: number | null;
  /** Percentual do menor preço de hoje em relação à média de 30 dias (negativo = mais barato). */
  diffVsAvgPct: number | null;
  airlines: string[];
}

export interface ChartBar {
  date: string;
  price: number;
  holiday: boolean;
  label: string | null;
}

const DAY = 86_400_000;

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Menor preço por dia de registro (recorded_at). */
export function dailyMinimums(records: PriceRecord[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of records) {
    const day = r.recorded_at.slice(0, 10);
    const price = Number(r.price);
    const cur = map.get(day);
    if (cur === undefined || price < cur) map.set(day, price);
  }
  return map;
}

export function computeRadarStats(records: PriceRecord[], now: Date = new Date()): RadarStats {
  if (records.length === 0) {
    return { todayMin: null, avg30d: null, min2y: null, diffVsAvgPct: null, airlines: [] };
  }
  const daily = dailyMinimums(records);
  const days = [...daily.keys()].sort();
  const latestDay = days[days.length - 1];
  const todayMin = daily.get(latestDay) ?? null;

  const cutoff30 = now.getTime() - 30 * DAY;
  const last30 = days.filter((d) => new Date(`${d}T00:00:00Z`).getTime() >= cutoff30).map((d) => daily.get(d)!);
  const avg30d = last30.length ? round2(last30.reduce((a, b) => a + b, 0) / last30.length) : null;

  const cutoff2y = now.getTime() - 730 * DAY;
  const in2y = records.filter((r) => new Date(r.recorded_at).getTime() >= cutoff2y).map((r) => Number(r.price));
  const min2y = in2y.length ? Math.min(...in2y) : null;

  const diffVsAvgPct = todayMin !== null && avg30d ? Math.round(((todayMin - avg30d) / avg30d) * 100) : null;

  const airlines = [...new Set(records.filter((r) => r.recorded_at.slice(0, 10) === latestDay && r.airline).map((r) => r.airline as string))];

  return { todayMin, avg30d, min2y, diffVsAvgPct, airlines };
}

/**
 * Barras do gráfico "Impacto de Feriados": menor preço por data de voo,
 * olhando só a coleta mais recente, marcando feriados e férias escolares.
 */
export function buildHolidayChart(records: PriceRecord[], calendar: CalendarDay[], maxBars = 14): ChartBar[] {
  if (records.length === 0) return [];
  const latest = records.reduce((m, r) => (r.recorded_at > m ? r.recorded_at : m), records[0].recorded_at).slice(0, 10);
  const byFlight = new Map<string, number>();
  for (const r of records) {
    if (r.recorded_at.slice(0, 10) !== latest) continue;
    const p = Number(r.price);
    const cur = byFlight.get(r.flight_date);
    if (cur === undefined || p < cur) byFlight.set(r.flight_date, p);
  }
  const cal = new Map(calendar.map((c) => [c.date_day, c]));
  return [...byFlight.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, maxBars)
    .map(([date, price]) => {
      const c = cal.get(date);
      const holiday = Boolean(c?.holiday_name) || Boolean(c?.is_school_vacation);
      return { date, price, holiday, label: c?.holiday_name ?? (c?.is_school_vacation ? 'Férias escolares' : null) };
    });
}

/** Altura da barra em % (o menor preço nunca fica com altura zero). */
export function barHeightPct(price: number, min: number, max: number): number {
  if (max <= min) return 100;
  return Math.round(20 + ((price - min) / (max - min)) * 80);
}

// ============================================================== R7
// Funções puras do Radar novo: destinos mais baratos saindo da cidade da pessoa,
// mês mais barato da rota do pacote, tendência do histórico e câmbio.

/** Uma tarifa como a Travelpayouts devolve (prices_for_dates e grouped_prices). */
export interface TpPrice {
  origin?: string;
  destination?: string;
  origin_airport?: string;
  destination_airport?: string;
  price?: number;
  airline?: string;
  flight_number?: string | number;
  departure_at?: string;
  return_at?: string;
  transfers?: number;
  return_transfers?: number;
  link?: string;
}

export interface PlaceInfo {
  name: string;
  countryCode: string | null;
  countryName: string | null;
}

export interface CheapDeal {
  destination: string;
  city: string;
  country: string | null;
  domestic: boolean;
  price: number;
  depart: string | null;
  ret: string | null;
  roundTrip: boolean;
  airline: string | null;
  transfers: number | null;
  url: string;
}

export interface MonthPrice {
  month: string; // AAAA-MM
  price: number;
  depart: string | null;
  ret: string | null;
  roundTrip: boolean;
  airline: string | null;
  transfers: number | null;
  url: string;
}

const AVIASALES_BASE = 'https://www.aviasales.com';

/** Link de compra com o marcador de afiliada. Sem o link da tarifa, abre a busca da rota na data. */
export function aviasalesLink(
  f: Pick<TpPrice, 'link' | 'departure_at' | 'return_at'>,
  origin: string,
  destination: string,
  marker: string,
): string {
  if (f.link) {
    const sep = f.link.includes('?') ? '&' : '?';
    return `${AVIASALES_BASE}${f.link}${sep}marker=${encodeURIComponent(marker)}`;
  }
  const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}${iso.slice(5, 7)}` : '');
  return `${AVIASALES_BASE}/search/${origin}${ddmm(f.departure_at)}${destination}${ddmm(f.return_at)}1?marker=${encodeURIComponent(marker)}`;
}

/**
 * Destinos mais baratos a partir de uma origem: um por destino, do mais barato para o mais caro.
 * Destino sem nome conhecido aparece pela sigla.
 */
export function buildCheapDeals(
  data: TpPrice[],
  places: Map<string, PlaceInfo>,
  origin: string,
  marker: string,
  limit = 12,
): CheapDeal[] {
  const best = new Map<string, TpPrice>();
  for (const f of data) {
    const d = (f.destination || '').toUpperCase();
    const price = Number(f.price);
    if (!/^[A-Z]{3}$/.test(d) || d === origin || !(price > 0)) continue;
    const cur = best.get(d);
    if (!cur || price < Number(cur.price)) best.set(d, f);
  }
  const originCountry = places.get(origin)?.countryCode ?? 'BR';
  return [...best.entries()]
    .sort(([, a], [, b]) => Number(a.price) - Number(b.price))
    .slice(0, limit)
    .map(([d, f]) => {
      const p = places.get(d);
      return {
        destination: d,
        city: p?.name ?? d,
        country: p?.countryName ?? null,
        domestic: p?.countryCode ? p.countryCode === originCountry : false,
        price: Math.round(Number(f.price)),
        depart: f.departure_at?.slice(0, 10) ?? null,
        ret: f.return_at?.slice(0, 10) ?? null,
        roundTrip: Boolean(f.return_at),
        airline: f.airline ?? null,
        transfers: typeof f.transfers === 'number' ? f.transfers : null,
        url: aviasalesLink(f, origin, d, marker),
      };
    });
}

/** Menor tarifa de cada mês (a partir do mês atual), em ordem de calendário. */
export function buildMonthPrices(
  data: Record<string, TpPrice> | null | undefined,
  origin: string,
  destination: string,
  marker: string,
  now: Date = new Date(),
): MonthPrice[] {
  if (!data) return [];
  const thisMonth = now.toISOString().slice(0, 7);
  return Object.entries(data)
    .map(([key, f]) => ({ key: (f.departure_at || key).slice(0, 7), f }))
    .filter(({ key, f }) => /^\d{4}-\d{2}$/.test(key) && key >= thisMonth && Number(f.price) > 0)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(({ key, f }) => ({
      month: key,
      price: Math.round(Number(f.price)),
      depart: f.departure_at?.slice(0, 10) ?? null,
      ret: f.return_at?.slice(0, 10) ?? null,
      roundTrip: Boolean(f.return_at),
      airline: f.airline ?? null,
      transfers: typeof f.transfers === 'number' ? f.transfers : null,
      url: aviasalesLink(f, origin, destination, marker),
    }));
}

/** O mês com a menor tarifa (null se a lista estiver vazia). */
export function cheapestMonth(list: MonthPrice[]): MonthPrice | null {
  return list.reduce<MonthPrice | null>((m, x) => (!m || x.price < m.price ? x : m), null);
}

/** Tendência: menor preço gravado em cada dia de coleta, dos últimos `days` dias. */
export function dailyTrend(records: PriceRecord[], days = 30, now: Date = new Date()): { day: string; price: number }[] {
  const cutoff = new Date(now.getTime() - days * DAY).toISOString().slice(0, 10);
  return [...dailyMinimums(records).entries()]
    .filter(([d]) => d >= cutoff)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, price]) => ({ day, price: Math.round(price) }));
}

export interface FxSummary {
  pair: string;
  now: number;
  changePct: number | null; // variação desde o primeiro dia da série
  points: { day: string; rate: number }[];
}

/** Câmbio de uma moeda: última cotação de cada dia e a variação no período. */
export function summarizeFx(
  rows: { currency_pair: string; rate: number | string; recorded_at: string }[],
  pair: string,
  current?: number | null,
): FxSummary | null {
  const byDay = new Map<string, { at: string; rate: number }>();
  for (const r of rows) {
    if (r.currency_pair !== pair) continue;
    const rate = Number(r.rate);
    if (!(rate > 0)) continue;
    const day = r.recorded_at.slice(0, 10);
    const cur = byDay.get(day);
    if (!cur || r.recorded_at > cur.at) byDay.set(day, { at: r.recorded_at, rate });
  }
  const points = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, rate: v.rate }));
  const now = current && current > 0 ? current : points[points.length - 1]?.rate;
  if (!now) return null;
  const first = points[0]?.rate;
  const changePct = first && points.length > 1 ? Math.round(((now - first) / first) * 1000) / 10 : null;
  return { pair, now, changePct, points };
}

/** "2027-01" -> "jan/2027" */
export function monthLabel(month: string): string {
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const m = Number(month.slice(5, 7));
  return m >= 1 && m <= 12 ? `${names[m - 1]}/${month.slice(0, 4)}` : month;
}
