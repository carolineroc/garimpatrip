// R6: clima da faixa do topo do Meu Pacote (funções puras, usadas no servidor e nos testes).
//   - Previsão real (MET Norway) quando a viagem está nos próximos 9 dias.
//   - Média histórica do mês (NASA POWER, 2001–2025) quando a viagem está mais longe ou já passou.
// A faixa sempre diz qual dos dois está mostrando.

export const FORECAST_HORIZON_DAYS = 8; // hoje + 8 dias = os 9 dias que a MET Norway cobre

export interface ForecastDay {
  date: string; // AAAA-MM-DD, no horário local do destino
  tmax: number | null;
  tmin: number | null;
  rain: number; // mm no dia
  symbol: string | null; // código da MET Norway, sem _day/_night (ex.: "partlycloudy")
}

export interface ClimateMonth {
  month: number; // 1 a 12
  tmax: number | null; // média das máximas do mês
  tmin: number | null; // média das mínimas do mês
  rainPerDay: number | null; // mm por dia, em média
}

export type WeatherResult =
  | { mode: "forecast"; source: "MET Norway"; days: ForecastDay[] }
  | { mode: "climate"; source: "NASA POWER"; period: string; months: ClimateMonth[] };

const pad = (n: number) => String(n).padStart(2, "0");
const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUtc = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * 86400000);

/** Data e hora local ("AAAA-MM-DD", hora 0–23) de um instante num fuso IANA. */
// Um formatador por fuso, criado uma vez só (criar um por horário da previsão é lento).
const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
    });
    partsFormatters.set(tz, f);
  }
  return f;
}

export function localParts(iso: string | Date, tz: string | null | undefined): { date: string; hour: number } {
  const when = typeof iso === "string" ? new Date(iso) : iso;
  try {
    const parts = partsFormatter(tz || "UTC").formatToParts(when);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
  } catch {
    return { date: when.toISOString().slice(0, 10), hour: when.getUTCHours() };
  }
}

/** Hoje no destino. */
export const todayIn = (tz?: string | null) => localParts(new Date(), tz).date;

/**
 * Decide o que mostrar.
 * - Sem datas: previsão dos próximos 5 dias.
 * - Viagem (ou parte dela) dentro dos próximos 9 dias: previsão desses dias (até 7).
 * - Mais longe ou já passou: média histórica dos meses da viagem (até 3).
 */
export function weatherPlan(
  start: string | null | undefined,
  end: string | null | undefined,
  today: string,
): { mode: "forecast"; days: string[] } | { mode: "climate"; months: number[] } {
  const last = addDays(today, FORECAST_HORIZON_DAYS);
  const s = start ? start.slice(0, 10) : null;
  const e = end ? end.slice(0, 10) : s;
  if (!s || !e) return { mode: "forecast", days: range(today, addDays(today, 4)) };
  if (e >= today && s <= last) {
    const from = s > today ? s : today;
    const to = e < last ? e : last;
    return { mode: "forecast", days: range(from, to).slice(0, 7) };
  }
  const months: number[] = [];
  for (let d = s; d <= e && months.length < 3; d = addDays(d, 1)) {
    const m = Number(d.slice(5, 7));
    if (!months.includes(m)) months.push(m);
  }
  return { mode: "climate", months };
}

function range(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 31; d = addDays(d, 1)) out.push(d);
  return out;
}

interface MetEntry {
  time: string;
  data?: {
    instant?: { details?: { air_temperature?: number } };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
  };
}

const baseSymbol = (s?: string) => (s ? s.replace(/_(day|night|polartwilight)$/, "") : null);

/** Junta as previsões de hora em hora (ou de 6 em 6 horas) em um resumo por dia local. */
export function summarizeForecast(timeseries: MetEntry[], tz: string | null | undefined, days: string[]): ForecastDay[] {
  const wanted = new Set(days);
  const acc = new Map<string, { temps: number[]; rain: number; symbol: string | null; symbolDist: number }>();
  for (const e of timeseries || []) {
    if (!e?.time) continue;
    const { date, hour } = localParts(e.time, tz);
    if (!wanted.has(date)) continue;
    const a = acc.get(date) ?? { temps: [], rain: 0, symbol: null, symbolDist: 99 };
    const t = e.data?.instant?.details?.air_temperature;
    if (typeof t === "number") a.temps.push(t);
    const one = e.data?.next_1_hours;
    const six = e.data?.next_6_hours;
    if (one?.details?.precipitation_amount != null) a.rain += one.details.precipitation_amount;
    else if (six?.details?.precipitation_amount != null) a.rain += six.details.precipitation_amount;
    // o símbolo do dia é o mais perto do meio-dia
    const sym = baseSymbol(six?.summary?.symbol_code ?? one?.summary?.symbol_code);
    const dist = Math.abs(hour - 12);
    if (sym && dist < a.symbolDist) {
      a.symbol = sym;
      a.symbolDist = dist;
    }
    acc.set(date, a);
  }
  return days
    .filter((d) => acc.has(d))
    .map((d) => {
      const a = acc.get(d)!;
      return {
        date: d,
        tmax: a.temps.length ? Math.round(Math.max(...a.temps)) : null,
        tmin: a.temps.length ? Math.round(Math.min(...a.temps)) : null,
        rain: Math.round(a.rain * 10) / 10,
        symbol: a.symbol,
      };
    });
}

const MONTH_KEYS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Lê a resposta da NASA POWER (climatologia) para os meses pedidos. -999 = sem dado. */
export function climateMonths(
  parameter: Record<string, Record<string, number>> | undefined,
  months: number[],
): ClimateMonth[] {
  const val = (p: string, m: number) => {
    const v = parameter?.[p]?.[MONTH_KEYS[m - 1]];
    return typeof v === "number" && v > -900 ? v : null;
  };
  const round = (v: number | null, dec = 0) => (v == null ? null : Math.round(v * 10 ** dec) / 10 ** dec);
  return months.map((m) => ({
    month: m,
    tmax: round(val("T2M_MAX_AVG", m)),
    tmin: round(val("T2M_MIN_AVG", m)),
    rainPerDay: round(val("PRECTOTCORR", m), 1),
  }));
}

/** Ícone do tempo a partir do código da MET Norway. */
export function weatherEmoji(symbol: string | null | undefined): string {
  const s = symbol || "";
  if (s.includes("thunder")) return "⛈️";
  if (s.includes("snow")) return "❄️";
  if (s.includes("sleet")) return "🌨️";
  if (s.includes("heavyrain")) return "🌧️";
  if (s.includes("rainshowers") || s.includes("lightrain")) return "🌦️";
  if (s.includes("rain")) return "🌧️";
  if (s === "fog") return "🌫️";
  if (s === "cloudy") return "☁️";
  if (s.includes("partlycloudy")) return "⛅";
  if (s.includes("fair")) return "🌤️";
  if (s.includes("clearsky")) return "☀️";
  return "🌡️";
}

/** Ícone da média do mês, pela chuva por dia. */
export function climateEmoji(rainPerDay: number | null | undefined): string {
  if (rainPerDay == null) return "🌡️";
  if (rainPerDay >= 6) return "🌧️";
  if (rainPerDay >= 3) return "🌦️";
  if (rainPerDay >= 1) return "⛅";
  return "☀️";
}

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
