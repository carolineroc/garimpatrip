// R6: acha (ou cria) o destino em destinations e, se vier tripId, liga a viagem a ele.
// Só para quem está logado. A ligação da viagem usa a sessão da pessoa: o RLS só deixa mexer nas próprias viagens.
import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { resolveDestination, type Diag } from "@/lib/destinations/server";

export async function POST(request: Request) {
  const sb = await createSupabaseServer();
  if (!sb) return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  const { data: claims } = await sb.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const label = typeof body?.label === "string" ? body.label.slice(0, 200) : "";
  if (label.trim().length < 2) return NextResponse.json({ error: "Destino vazio." }, { status: 400 });

  const diag: Diag = []; // R6b: motivos de falha, para achar o problema pelo console do navegador
  const destination = await resolveDestination({
    label,
    lat: typeof body?.lat === "number" ? body.lat : null,
    lon: typeof body?.lon === "number" ? body.lon : null,
    iata: typeof body?.iata === "string" ? body.iata : null,
  }, diag);
  if (diag.length) console.warn("destino", label, "→", diag.join(" | "));
  if (!destination) return NextResponse.json({ destination: null, reason: diag.join(" | ") || null });

  const tripId = typeof body?.tripId === "string" ? body.tripId : null;
  if (tripId && destination.id) { // id vazio = não gravado (ver reason)
    const { error } = await sb.from("trips").update({ destination_id: destination.id }).eq("id", tripId);
    if (error) console.error("Não foi possível ligar a viagem ao destino:", error.message);
  }
  return NextResponse.json({ destination, reason: diag.join(" | ") || null });
}
