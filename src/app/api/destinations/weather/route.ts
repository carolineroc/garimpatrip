// R6: clima da faixa do Meu Pacote.
//   Viagem nos próximos 9 dias -> previsão da MET Norway (cache de 3 horas, como a MET pede).
//   Viagem mais longe ou já passada -> média do mês da NASA POWER (cache de 30 dias).
// As duas são grátis e não pedem chave. As chamadas entram no painel de chamadas (apiGate).
import { NextResponse } from "next/server";
import { apiFetch, QuotaBlockedError } from "@/lib/apiGate";
import { createSupabaseServer } from "@/lib/supabase/server";
import { GARIMPATRIP_USER_AGENT, MET_NORWAY_FORECAST_URL, NASA_POWER_CLIMATOLOGY_URL } from "@/lib/thirdPartyUrls/externalUrls";
import { climateMonths, summarizeForecast, todayIn, weatherPlan, type WeatherResult } from "@/lib/weather";

const HEADERS = { "User-Agent": GARIMPATRIP_USER_AGENT, Accept: "application/json" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const sb = await createSupabaseServer();
  if (sb) {
    const { data } = await sb.auth.getClaims();
    if (!data?.claims?.sub) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });
  }

  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: "Coordenadas inválidas." }, { status: 400 });
  }
  const start = DATE.test(q.get("start") || "") ? q.get("start") : null;
  const end = DATE.test(q.get("end") || "") ? q.get("end") : null;
  let tz = q.get("tz") || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    tz = "UTC";
  }

  const plan = weatherPlan(start, end, todayIn(tz));
  try {
    if (plan.mode === "forecast") {
      // a MET Norway pede no máximo 4 casas decimais; 2 casas (~1 km) aproveitam melhor o cache
      const qs = new URLSearchParams({ lat: lat.toFixed(2), lon: lon.toFixed(2) });
      const res = await apiFetch(`${MET_NORWAY_FORECAST_URL}?${qs}`, { headers: HEADERS, next: { revalidate: 10800 } });
      if (!res.ok) return NextResponse.json({ weather: null });
      const data = await res.json();
      const days = summarizeForecast(data?.properties?.timeseries ?? [], tz, plan.days);
      const weather: WeatherResult = { mode: "forecast", source: "MET Norway", days };
      return NextResponse.json({ weather: days.length ? weather : null });
    }

    // NASA POWER: a meteorologia tem resolução de ~0,5°, então arredonda para 0,5° (mais cache, menos chamadas)
    const half = (v: number) => (Math.round(v * 2) / 2).toFixed(1);
    const qs = new URLSearchParams({
      parameters: "T2M_MAX_AVG,T2M_MIN_AVG,PRECTOTCORR",
      community: "RE",
      latitude: half(lat),
      longitude: half(lon),
      format: "JSON",
    });
    const res = await apiFetch(`${NASA_POWER_CLIMATOLOGY_URL}?${qs}`, { headers: HEADERS, next: { revalidate: 2592000 } });
    if (!res.ok) return NextResponse.json({ weather: null });
    const data = await res.json();
    const months = climateMonths(data?.properties?.parameter, plan.months);
    const range = String(data?.header?.range || "");
    const years = range.match(/(\d{4})\D+(\d{4})\s*$/);
    const weather: WeatherResult = {
      mode: "climate",
      source: "NASA POWER",
      period: years ? `${years[1]}–${years[2]}` : "2001–2025",
      months,
    };
    return NextResponse.json({ weather: months.some((m) => m.tmax !== null) ? weather : null });
  } catch (err) {
    if (!(err instanceof QuotaBlockedError)) console.error("Clima do destino:", err instanceof Error ? err.message : err);
    return NextResponse.json({ weather: null });
  }
}
