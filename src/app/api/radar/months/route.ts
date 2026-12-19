// R7: GET /api/radar/months?origin=GRU&destination=SSA
// Menor tarifa de cada mês da rota (para mostrar o mês mais barato do destino do pacote).
import { NextResponse } from "next/server";
import { QuotaBlockedError } from "@/lib/apiGate";
import { monthsFor, RadarConfigError } from "@/lib/radarLive";

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const origin = (sp.get("origin") || "").trim().toUpperCase();
  const destination = (sp.get("destination") || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination) || origin === destination) {
    return NextResponse.json({ months: [], error: "Rota inválida." }, { status: 400 });
  }
  try {
    return NextResponse.json({ origin, destination, months: await monthsFor(origin, destination) });
  } catch (err) {
    if (err instanceof QuotaBlockedError) {
      return NextResponse.json({ months: [], error: "Limite diário de consultas de passagens atingido. Tente mais tarde." }, { status: 503 });
    }
    if (err instanceof RadarConfigError) {
      return NextResponse.json({ months: [], error: "Busca de passagens não configurada." }, { status: 503 });
    }
    return NextResponse.json({ months: [], error: "Não foi possível consultar as passagens agora." }, { status: 502 });
  }
}
