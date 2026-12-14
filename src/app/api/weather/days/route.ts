// Etapa 4g: clima por dia para o calendário do pacote.
// GET /api/weather/days?destination=Orlando&start=2027-01-12&end=2027-01-19
// Previsão: cache de 1 hora. Média histórica: cache de 30 dias (não muda).
import { NextResponse } from "next/server";
import { geocode, logApiTelemetry } from "@/lib/providers";
import type { DayWeather, DaysWeatherResponse } from "@/lib/weather";

const FORECAST_TTL = 3600; // 1 hora
const HISTORY_TTL = 60 * 60 * 24 * 30; // 30 dias
const HISTORY_YEARS = 10;
const MAX_DAYS = 62;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

async function getJson<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), next: { revalidate } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < MAX_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Mesma data em outro ano (29/02 vira 28/02 em ano não bissexto). */
function sameDayIn(iso: string, year: number): string {
  const md = iso.slice(5);
  if (md === "02-29") {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return `${year}-${leap ? "02-29" : "02-28"}`;
  }
  return `${year}-${md}`;
}

const round = (n: number) => Math.round(n);

interface Daily {
  time: string[];
  weather_code?: (number | null)[];
  temperature_2m_max?: (number | null)[];
  temperature_2m_min?: (number | null)[];
  precipitation_probability_max?: (number | null)[];
  precipitation_sum?: (number | null)[];
}

export async function GET(request: Request) {
  const t0 = Date.now();
  const { searchParams } = new URL(request.url);
  const destination = (searchParams.get("destination") ?? "").trim();
  const start = searchParams.get("start") ?? "";
  const end = searchParams.get("end") ?? "";
  if (destination.length < 2 || !ISO.test(start) || !ISO.test(end) || end < start) {
    return NextResponse.json({ error: "Informe destino, início e fim (AAAA-MM-DD)." }, { status: 400 });
  }

  const point = await geocode(destination);
  if (!point) {
    return NextResponse.json({ error: "Não encontrei este destino para o clima." }, { status: 404 });
  }
  const lat = point.lat.toFixed(3);
  const lon = point.lon.toFixed(3);
  const wanted = daysBetween(start, end);
  const result: Record<string, DayWeather> = {};

  // 1) Previsão real (cobre de 2 dias atrás até ~15 dias à frente)
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&forecast_days=16&past_days=2`;
    const data = await getJson<{ daily?: Daily }>(url, FORECAST_TTL);
    const d = data.daily;
    if (d) {
      d.time.forEach((day, k) => {
        if (!wanted.includes(day)) return;
        const tmax = d.temperature_2m_max?.[k];
        const tmin = d.temperature_2m_min?.[k];
        if (tmax == null || tmin == null) return;
        result[day] = {
          kind: "forecast",
          tmax: round(tmax),
          tmin: round(tmin),
          rain: d.precipitation_probability_max?.[k] ?? null,
          code: d.weather_code?.[k] ?? null,
        };
      });
    }
  } catch {
    // sem previsão: os dias caem na média histórica
  }

  // 2) Média histórica para os dias que a previsão não cobriu
  const missing = wanted.filter((day) => !result[day]);
  let historyFailed = false;
  if (missing.length) {
    const first = missing[0];
    const last = missing[missing.length - 1];
    const thisYear = new Date().getUTCFullYear();
    const years = Array.from({ length: HISTORY_YEARS }, (_, k) => thisYear - 1 - k);
    const acc = new Map<string, { max: number[]; min: number[]; rainy: number; n: number }>();
    const responses = await Promise.all(
      years.map(async (y) => {
        // mesmo intervalo de datas, deslocado para o ano y (trata viagens que cruzam o ano novo)
        const offset = y - Number(first.slice(0, 4));
        const s = sameDayIn(first, y);
        const e = sameDayIn(last, Number(last.slice(0, 4)) + offset);
        const url =
          `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
          `&start_date=${s}&end_date=${e}` +
          `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;
        try {
          return (await getJson<{ daily?: Daily }>(url, HISTORY_TTL)).daily ?? null;
        } catch {
          return null;
        }
      }),
    );
    responses.forEach((d) => {
      if (!d) return;
      d.time.forEach((day, k) => {
        const tmax = d.temperature_2m_max?.[k];
        const tmin = d.temperature_2m_min?.[k];
        if (tmax == null || tmin == null) return;
        const md = day.slice(5);
        const a = acc.get(md) ?? { max: [], min: [], rainy: 0, n: 0 };
        a.max.push(tmax);
        a.min.push(tmin);
        a.n += 1;
        if ((d.precipitation_sum?.[k] ?? 0) >= 1) a.rainy += 1;
        acc.set(md, a);
      });
    });
    const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    missing.forEach((day) => {
      const a = acc.get(day.slice(5)) ?? acc.get(day.slice(5) === "02-29" ? "02-28" : "");
      if (!a || !a.n) return;
      result[day] = {
        kind: "historical",
        tmax: round(avg(a.max)),
        tmin: round(avg(a.min)),
        rain: round((a.rainy / a.n) * 100),
        code: null,
      };
    });
    historyFailed = responses.every((r) => !r);
  }

  logApiTelemetry("open_meteo", "weather_days", Object.keys(result).length ? "success" : "error", destination, Date.now() - t0, {
    days: wanted.length,
    historical: missing.length,
    history_failed: historyFailed,
  });

  const body: DaysWeatherResponse = { place: point.label, days: result };
  return NextResponse.json(body, {
    headers: { "Cache-Control": `public, s-maxage=${FORECAST_TTL}, stale-while-revalidate=600` },
  });
}
