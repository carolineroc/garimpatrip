// R5: porta única dos eventos que vêm do navegador. Só aceita os tipos de CLIENT_EVENTS,
// do próprio site e com corpo pequeno. A localização vem da Vercel (não do navegador).
import { NextResponse } from "next/server";
import { COOKIE_CHANNEL, SESSION_MAX_AGE, channelFor, clean, cleanDetails, cleanPath, isClientEvent } from "@/lib/events/shared";
import { currentUserId, readCookie, recordEvent } from "@/lib/events/server";

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ ok: false }, { status: 403 });

  const raw = await request.text();
  if (raw.length > 2000) return NextResponse.json({ ok: false }, { status: 413 });
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!b || typeof b !== "object" || !isClientEvent(b.type)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true });
  const metadata: Record<string, unknown> = cleanDetails(b);
  let channel = readCookie(request, COOKIE_CHANNEL);

  if (b.type === "page_view") {
    const utm = (b.utm && typeof b.utm === "object" ? b.utm : {}) as Record<string, unknown>;
    const utmSource = clean(utm.source, 40);
    // Canal novo só no começo da visita (ou quando o link traz utm_source)
    if (!channel || utmSource) {
      const found = channelFor({
        referrer: clean(b.referrer, 300),
        utmSource,
        host: request.headers.get("host"),
      });
      if (found) {
        channel = found.channel;
        metadata.landing = true;
        metadata.referrer_host = found.referrer_host;
        if (utmSource) {
          metadata.utm_source = utmSource;
          metadata.utm_medium = clean(utm.medium, 40);
          metadata.utm_campaign = clean(utm.campaign, 60);
        }
        res.cookies.set(COOKIE_CHANNEL, encodeURIComponent(channel), {
          httpOnly: true,
          sameSite: "lax",
          secure: new URL(request.url).protocol === "https:",
          path: "/",
          maxAge: SESSION_MAX_AGE,
        });
      }
    }
  }

  await recordEvent(
    request,
    {
      event_type: b.type,
      page_path: cleanPath(b.path),
      destination: clean(b.destination, 100),
      category: clean(b.category, 60),
      user_id: await currentUserId(),
      metadata,
    },
    { channel: channel ? decodeURIComponent(channel) : null },
  );
  return res;
}
