// Clique num parceiro: grava em site_events (event_type = 'affiliate_click') e redireciona.
// R5: usa a mesma gravação dos outros eventos (visita, canal, aparelho, localização) e
// grava depois de redirecionar, então a pessoa não espera.
import { NextResponse, after } from "next/server";
import { AVAILABLE_PARTNERS } from "@/lib/affiliates";
import { recordEvent } from "@/lib/events/server";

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

  after(() => recordEvent(request, {
    event_type: "affiliate_click",
    page_path: new URL(request.url).pathname,
    partner_name: partner.name,
    category: partner.category,
    url: partner.fallbackUrl,
    metadata: { source: "redirect_link", partner_id: partner.id },
  }));

  return NextResponse.redirect(partner.fallbackUrl, 302);
}
