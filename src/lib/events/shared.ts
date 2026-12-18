// R5: regras dos eventos do site. Sem acesso a banco: usado pelo servidor, pelo proxy e pelos testes.

// Eventos que o navegador pode mandar. Busca, cadastro, login e clique em parceiro
// são gravados direto pelo servidor, então não entram nesta lista.
export const CLIENT_EVENTS = ["page_view", "trip_created", "trip_deleted", "package_item_added"] as const;
export type ClientEvent = (typeof CLIENT_EVENTS)[number];
export const isClientEvent = (v: unknown): v is ClientEvent =>
  typeof v === "string" && (CLIENT_EVENTS as readonly string[]).includes(v);

// Cookies anônimos (código aleatório, sem dado pessoal)
export const COOKIE_VISITOR = "gt_vid"; // mesmo navegador, por 1 ano: visitantes únicos
export const COOKIE_SESSION = "gt_sid"; // uma visita: expira após 30 min sem atividade
export const COOKIE_CHANNEL = "gt_src"; // de onde veio esta visita (google, instagram...)
export const VISITOR_MAX_AGE = 365 * 24 * 60 * 60;
export const SESSION_MAX_AGE = 30 * 60;

const BOT_RE =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pagespeed|vercel|uptime|monitor|curl|wget|python-requests|axios|node-fetch/i;

/** Robôs de busca, verificadores e scripts não contam como visita. */
export function isBot(ua: string | null | undefined): boolean {
  return !ua || BOT_RE.test(ua);
}

export function deviceType(ua: string | null | undefined): "mobile" | "tablet" | "desktop" {
  const s = ua || "";
  if (/ipad|tablet|kindle|silk|android(?!.*mobile)/i.test(s)) return "tablet";
  if (/mobi|iphone|ipod|android|windows phone/i.test(s)) return "mobile";
  return "desktop";
}

const CHANNELS: Array<[RegExp, string]> = [
  [/(^|\.)google\.|googleads|^gclid$/, "google"],
  [/(^|\.)bing\.com$|^bing$/, "bing"],
  [/duckduckgo|yahoo|ecosia|yandex|baidu|brave/, "outras buscas"],
  [/instagram|^ig$/, "instagram"],
  [/facebook|^fb$|(^|\.)fb\.com$/, "facebook"],
  [/whatsapp|(^|\.)wa\.me$/, "whatsapp"],
  [/(^|\.)t\.co$|twitter|(^|\.)x\.com$|^x$/, "x"],
  [/tiktok/, "tiktok"],
  [/youtube|youtu\.be/, "youtube"],
  [/linkedin|lnkd\.in/, "linkedin"],
  [/pinterest/, "pinterest"],
  [/telegram|(^|\.)t\.me$/, "telegram"],
  [/chatgpt|openai|perplexity|gemini|claude|copilot/, "ia"],
  [/gmail|outlook|mail\./, "email"],
];

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * De onde veio a visita. Prioridade: utm_source do link; depois o site anterior (referrer).
 * Retorna null quando o "site anterior" é o próprio GarimpaTrip ou o login do Google
 * (não é uma visita nova, então o canal que já estava vale).
 */
export function channelFor(input: {
  referrer?: string | null;
  utmSource?: string | null;
  host?: string | null;
}): { channel: string; referrer_host: string | null } | null {
  const utm = (input.utmSource || "").trim().toLowerCase().slice(0, 40);
  const refHost = hostOf(input.referrer);
  const ownHost = (input.host || "").toLowerCase().replace(/^www\./, "").split(":")[0];
  if (utm) {
    const hit = CHANNELS.find(([re]) => re.test(utm));
    return { channel: hit ? hit[1] : utm, referrer_host: refHost };
  }
  if (!refHost) return { channel: "direto", referrer_host: null };
  if (refHost === ownHost || refHost === "accounts.google.com") return null;
  const hit = CHANNELS.find(([re]) => re.test(refHost));
  return { channel: hit ? hit[1] : "outro site", referrer_host: refHost };
}

/** Texto curto e sem < >. Vazio vira null. */
export function clean(v: unknown, max = 100): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[<>]/g, "").trim().slice(0, max);
  return s || null;
}

/** Só o caminho da página, sem ?parâmetros (eles podem ter dados da viagem). */
export function cleanPath(v: unknown): string {
  if (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//")) return "/";
  return v.split(/[?#]/)[0].slice(0, 200) || "/";
}

/** Detalhes que o navegador pode mandar junto com o evento (o resto é ignorado). */
export function cleanDetails(b: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const source = typeof b.source === "string" ? b.source : "";
  if (["descobrir", "meu_pacote", "minhas_viagens", "exemplo"].includes(source)) out.source = source;
  for (const k of ["category_id", "count"] as const) {
    const n = b[k];
    if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1000) out[k] = n;
  }
  return out;
}
