// R2a: recebe do navegador o aviso de uma chamada a API externa (Photon, Open-Meteo,
// Travelpayouts) e grava em api_calls com metadata.origem = "navegador".
// Não consome cota: essas APIs limitam por IP, e cada visitante tem o seu.
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { BROWSER_PROVIDERS } from "@/lib/apiProviders";

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 2000) return NextResponse.json({ ok: false }, { status: 413 });
    const b = JSON.parse(raw) as Record<string, unknown>;
    const provider = String(b.provider || "");
    if (!(BROWSER_PROVIDERS as readonly string[]).includes(provider)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const num = (v: unknown, max: number) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
    const admin = getSupabaseAdmin();
    if (!admin) return NextResponse.json({ ok: false }, { status: 503 });
    const country = request.headers.get("x-vercel-ip-country");
    await admin.from("api_calls").insert({
      provider,
      endpoint: String(b.endpoint || "").slice(0, 200) || provider,
      success: b.success === true,
      status_code: num(b.status_code, 999),
      latency_ms: num(b.latency_ms, 120_000),
      blocked_by_quota: false,
      error_message: b.error_message ? String(b.error_message).slice(0, 300) : null,
      metadata: { origem: "navegador", pais: country || null },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
