// Etapa 2c: endereço a partir das coordenadas (Geoapify reverse geocoding).
// Usado ao guardar um passeio da OpenTripMap, que só traz o ponto no mapa.
// GET /api/geo/reverse?lat=-23.0&lon=-44.3  ->  { address: "Rua ..., Angra dos Reis" | null }
import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/apiGate";
import { GEOAPIFY_GEOCODE_REVERSE_URL } from "@/lib/thirdPartyUrls/externalUrls";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    return NextResponse.json({ error: "Coordenadas inválidas." }, { status: 400 });
  }
  const key = process.env.GEOAPIFY_API_KEY;
  if (!key) return NextResponse.json({ address: null });

  try {
    const res = await apiFetch(
      `${GEOAPIFY_GEOCODE_REVERSE_URL}?lat=${lat}&lon=${lon}&lang=pt&apiKey=${key}`,
      { next: { revalidate: 86400 } },
      { timeoutMs: 8000 },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      features?: { properties?: { formatted?: string } }[];
    };
    const address = data.features?.[0]?.properties?.formatted ?? null;
    return NextResponse.json({ address });
  } catch (err: any) {
    return NextResponse.json({ address: null });
  }
}
