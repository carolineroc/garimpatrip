import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_CHANNEL, COOKIE_SESSION, COOKIE_VISITOR, SESSION_MAX_AGE, VISITOR_MAX_AGE } from '@/lib/events/shared'; // R5

// R5: cookies anônimos da visita (códigos aleatórios). A visita é renovada a cada página.
function visitCookies(request: NextRequest, response: NextResponse) {
  const base = { httpOnly: true, sameSite: 'lax' as const, secure: request.nextUrl.protocol === 'https:', path: '/' };
  const vid = request.cookies.get(COOKIE_VISITOR)?.value || crypto.randomUUID();
  const sid = request.cookies.get(COOKIE_SESSION)?.value || crypto.randomUUID();
  response.cookies.set(COOKIE_VISITOR, vid, { ...base, maxAge: VISITOR_MAX_AGE });
  response.cookies.set(COOKIE_SESSION, sid, { ...base, maxAge: SESSION_MAX_AGE });
  const src = request.cookies.get(COOKIE_CHANNEL)?.value;
  if (src && request.cookies.get(COOKIE_SESSION)) response.cookies.set(COOKIE_CHANNEL, src, { ...base, maxAge: SESSION_MAX_AGE });
  return response;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return visitCookies(request, response);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  await supabase.auth.getUser();
  return visitCookies(request, response);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|api/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
