import "server-only";
// R2a: porta única do servidor para as APIs externas.
// Toda chamada passa por aqui e:
//   1. consome a cota (consume_api_quota). Se a API chegou a 90% do limite gratuito,
//      não chama e lança QuotaBlockedError;
//   2. chama a API, com limite de tempo;
//   3. grava uma linha em api_calls (sucesso, código, tempo, se foi barrada).
// Respostas boas ficam no cache do Next (padrão 30 min). Uma resposta que veio do
// cache não chama a API, então não gasta cota e não entra em api_calls.
// Se o Supabase não responder, a chamada é liberada: o site não para por causa do painel.
import { unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { endpointFromUrl, providerFromUrl } from "@/lib/apiProviders";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_REVALIDATE_S = 1800;

export class QuotaBlockedError extends Error {
  constructor(public provider: string, public period: string | null) {
    super(`Cota de ${provider} atingiu 90%${period ? ` (${period})` : ""}`);
    this.name = "QuotaBlockedError";
  }
}

class NotOkError extends Error {
  constructor(public status: number, public body: string) {
    super(`HTTP ${status}`);
    this.name = "NotOkError";
  }
}

export interface ApiFetchOptions {
  /** limite de tempo em ms (padrão 10 s) */
  timeoutMs?: number;
  /** destino pesquisado, para o painel */
  destination?: string | null;
}

let admin: ReturnType<typeof getSupabaseAdmin> | undefined;
function db() {
  if (admin === undefined) admin = getSupabaseAdmin();
  return admin;
}

async function consumeQuota(provider: string): Promise<{ allowed: boolean; period: string | null }> {
  const client = db();
  if (!client) return { allowed: true, period: null };
  try {
    const { data, error } = await client.rpc("consume_api_quota", { p_provider: provider, p_count: 1 });
    if (error || !Array.isArray(data) || data.length === 0) return { allowed: true, period: null };
    const rows = data as { allowed: boolean; period: string | null; used: number | null; block_at: number | null }[];
    if (rows[0].allowed) return { allowed: true, period: null };
    const hit = rows.find((r) => r.used != null && r.block_at != null && r.used >= r.block_at);
    return { allowed: false, period: hit?.period ?? rows[0].period ?? null };
  } catch {
    return { allowed: true, period: null };
  }
}

async function logCall(row: {
  provider: string;
  endpoint: string;
  success: boolean;
  status_code: number | null;
  latency_ms: number | null;
  blocked_by_quota?: boolean;
  error_message?: string | null;
  destination?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const client = db();
  if (!client) return;
  try {
    await client.from("api_calls").insert({
      ...row,
      blocked_by_quota: row.blocked_by_quota ?? false,
      error_message: row.error_message ? row.error_message.slice(0, 500) : null,
      metadata: { origem: "servidor", ...(row.metadata ?? {}) },
    });
  } catch {
    // o painel nunca derruba o site
  }
}

async function callAndLog(
  provider: string,
  endpoint: string,
  url: string,
  init: RequestInit,
  opts: ApiFetchOptions,
): Promise<{ status: number; body: string; contentType: string | null }> {
  const quota = await consumeQuota(provider);
  if (!quota.allowed) {
    await logCall({
      provider, endpoint, success: false, status_code: null, latency_ms: null,
      blocked_by_quota: true, error_message: `bloqueada: 90% da cota ${quota.period ?? ""}`.trim(),
      destination: opts.destination ?? null,
    });
    throw new QuotaBlockedError(provider, quota.period);
  }

  const t0 = Date.now();
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (err) {
    await logCall({
      provider, endpoint, success: false, status_code: null, latency_ms: Date.now() - t0,
      error_message: err instanceof Error ? err.message : String(err),
      destination: opts.destination ?? null,
    });
    throw err;
  }
  const body = await res.text();
  const latency = Date.now() - t0;
  await logCall({
    provider, endpoint, success: res.ok, status_code: res.status, latency_ms: latency,
    error_message: res.ok ? null : body.slice(0, 300),
    destination: opts.destination ?? null,
  });
  if (!res.ok) throw new NotOkError(res.status, body);
  return { status: res.status, body, contentType: res.headers.get("content-type") };
}

/**
 * Igual ao fetch, para APIs externas chamadas pelo servidor.
 * Lança QuotaBlockedError quando a API chegou a 90% da cota.
 * Respostas com erro (4xx/5xx) voltam como Response com res.ok = false e não vão para o cache.
 */
export async function apiFetch(
  url: string,
  init: RequestInit & { next?: { revalidate?: number | false } } = {},
  opts: ApiFetchOptions = {},
): Promise<Response> {
  const provider = providerFromUrl(url);
  const endpoint = endpointFromUrl(url);
  const { next, cache, signal: _ignored, ...rest } = init;
  const method = (rest.method || "GET").toUpperCase();
  const bodyKey = typeof rest.body === "string" ? rest.body : "";
  const revalidate = next?.revalidate ?? DEFAULT_REVALIDATE_S;
  const noCache = cache === "no-store" || revalidate === 0;

  const run = () => callAndLog(provider, endpoint, url, rest, opts);
  try {
    const out = noCache
      ? await run()
      : await unstable_cache(run, ["api-gate", provider, method, url, bodyKey], {
          revalidate: revalidate === false ? false : revalidate,
        })();
    return new Response(out.body, {
      status: out.status,
      headers: out.contentType ? { "content-type": out.contentType } : undefined,
    });
  } catch (err) {
    if (err instanceof NotOkError) return new Response(err.body, { status: err.status });
    throw err;
  }
}

/** apiFetch + JSON. Lança erro se a resposta não for 2xx. */
export async function apiJson<T>(
  url: string,
  init: RequestInit & { next?: { revalidate?: number | false } } = {},
  opts: ApiFetchOptions = {},
): Promise<T> {
  const res = await apiFetch(url, init, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
