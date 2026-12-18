// R2e: GET /api/geo/origin
// Descobre a cidade com aeroporto mais perto de quem visita, pelo IP da conexão
// (serviço gratuito "whereami" da Travelpayouts, sem chave). Precisão de cidade.
// Sem IP público (ex.: rodando no seu computador) ou se falhar, devolve origin: null
// e o site fica com São Paulo (GRU).
import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/apiGate";
import { TRAVELPAYOUTS_WHEREAMI_URL } from "@/lib/thirdPartyUrls/externalUrls";

export const dynamic = "force-dynamic";

function ipDoVisitante(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = (fwd ? fwd.split(",")[0] : req.headers.get("x-real-ip") || "").trim();
  if (!ip) return null;
  // endereços locais e privados não servem para localizar
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80)/i.test(ip)) return null;
  return ip;
}

export async function GET(req: Request) {
  const ip = ipDoVisitante(req);
  if (!ip) return NextResponse.json({ origin: null });
  try {
    const url = `${TRAVELPAYOUTS_WHEREAMI_URL}?locale=pt&ip=${encodeURIComponent(ip)}`;
    const res = await apiFetch(url, { next: { revalidate: 86400 } }, { timeoutMs: 4000 });
    if (!res.ok) return NextResponse.json({ origin: null });
    const data = (await res.json()) as { iata?: string; name?: string };
    if (!data?.iata || !/^[A-Z]{3}$/.test(data.iata) || !data.name) {
      return NextResponse.json({ origin: null });
    }
    return NextResponse.json({ origin: `${data.name} (${data.iata})` });
  } catch {
    return NextResponse.json({ origin: null });
  }
}
