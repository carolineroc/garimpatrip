// R7: GET /api/radar/cheapest?origin=REC
// Destinos mais baratos saindo da cidade (preços do cache da Aviasales, com link de compra).
import { NextResponse } from "next/server";
import { QuotaBlockedError } from "@/lib/apiGate";
import { cheapestFrom, placeName, RadarConfigError } from "@/lib/radarLive";

export async function GET(request: Request) {
  const origin = (new URL(request.url).searchParams.get("origin") || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin)) {
    return NextResponse.json({ deals: [], error: "Informe a sigla da cidade de origem (ex.: REC)." }, { status: 400 });
  }
  try {
    const [deals, originName] = await Promise.all([cheapestFrom(origin), placeName(origin)]);
    return NextResponse.json({ origin, originName, deals });
  } catch (err) {
    if (err instanceof QuotaBlockedError) {
      return NextResponse.json({ origin, deals: [], error: "Limite diário de consultas de passagens atingido. Tente mais tarde." }, { status: 503 });
    }
    if (err instanceof RadarConfigError) {
      return NextResponse.json({ origin, deals: [], error: "Busca de passagens não configurada." }, { status: 503 });
    }
    return NextResponse.json({ origin, deals: [], error: "Não foi possível consultar as passagens agora." }, { status: 502 });
  }
}
