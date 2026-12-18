// R5: única forma de gravar em site_events. Completa cada evento com:
// visita anônima (cookies gt_vid/gt_sid), canal de origem (gt_src), tipo de aparelho e
// país/estado/cidade aproximados que a Vercel informa pelo IP. O IP não é gravado.
// Se a gravação falhar, o site segue normalmente.
import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServer } from "@/lib/supabase/server";
import { COOKIE_CHANNEL, COOKIE_SESSION, COOKIE_VISITOR, deviceType, isBot } from "@/lib/events/shared";

export type SiteEvent = {
  event_type: string;
  page_path?: string | null;
  destination?: string | null;
  origin?: string | null;
  partner_name?: string | null;
  category?: string | null;
  search_term?: string | null;
  found_results?: boolean | null;
  url?: string | null;
  user_id?: string | null;
  metadata?: Record<string, unknown>;
};

function header(request: Request, name: string): string | null {
  const v = request.headers.get(name);
  if (!v) return null;
  try {
    return decodeURIComponent(v).slice(0, 100);
  } catch {
    return v.slice(0, 100);
  }
}

export function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      return v ? v.slice(0, 64) : null;
    }
  }
  return null;
}

/** Quem está logado (ou null). Não derruba nada se falhar. */
export async function currentUserId(): Promise<string | null> {
  try {
    const sb = await createSupabaseServer();
    if (!sb) return null;
    const { data } = await sb.auth.getClaims();
    const sub = data?.claims?.sub;
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
}

export async function recordEvent(
  request: Request,
  ev: SiteEvent,
  opts: { channel?: string | null } = {},
): Promise<void> {
  const ua = request.headers.get("user-agent");
  if (isBot(ua)) return;
  const admin = getSupabaseAdmin();
  if (!admin) return;
  try {
    const { error } = await admin.from("site_events").insert({
      event_type: ev.event_type,
      page_path: ev.page_path || "/",
      destination: ev.destination ?? null,
      origin: ev.origin ?? null,
      partner_name: ev.partner_name ?? null,
      category: ev.category ?? null,
      search_term: ev.search_term ?? null,
      found_results: ev.found_results ?? true,
      url: ev.url ?? null,
      country: header(request, "x-vercel-ip-country"),
      region: header(request, "x-vercel-ip-country-region"),
      city: header(request, "x-vercel-ip-city"),
      user_id: ev.user_id ?? null,
      session_id: readCookie(request, COOKIE_SESSION),
      metadata: {
        ...(ev.metadata || {}),
        visitor_id: readCookie(request, COOKIE_VISITOR),
        channel: opts.channel ?? readCookie(request, COOKIE_CHANNEL),
        device: deviceType(ua),
      },
    });
    if (error) console.error("[site_events] evento não gravado:", ev.event_type, error.message);
  } catch (e) {
    console.error("[site_events] evento não gravado:", ev.event_type, e);
  }
}
