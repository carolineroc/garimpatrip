// Clique num parceiro: grava em site_events (event_type = 'affiliate_click') e redireciona.
// R2c: colunas acertadas com a migração 002 (antes o insert falhava sem aviso).
// Se a gravação falhar, a pessoa é redirecionada do mesmo jeito.
import { NextResponse } from "next/server";
import { AVAILABLE_PARTNERS } from "@/lib/affiliates";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const header = (request: Request, name: string) => {
  const v = request.headers.get(name);
  if (!v) return null;
  try {
    return decodeURIComponent(v).slice(0, 100);
  } catch {
    return v.slice(0, 100);
  }
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ partner: string }> },
) {
  const resolvedParams = await params;
  const partnerId = resolvedParams.partner?.toLowerCase();
  const partner = AVAILABLE_PARTNERS[partnerId];

  if (!partner) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { error } = await admin.from("site_events").insert({
        event_type: "affiliate_click",
        page_path: new URL(request.url).pathname,
        partner_name: partner.name,
        category: partner.category,
        url: partner.fallbackUrl,
        country: header(request, "x-vercel-ip-country") || "BR",
        region: header(request, "x-vercel-ip-country-region"),
        city: header(request, "x-vercel-ip-city"),
        metadata: { source: "redirect_link", partner_id: partner.id },
      });
      if (error) console.error("[site_events] clique não gravado:", error.message);
    } catch (e) {
      console.error("[site_events] clique não gravado:", e);
    }
  }

  return NextResponse.redirect(partner.fallbackUrl, 302);
}
