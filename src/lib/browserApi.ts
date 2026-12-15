// R2a: chamadas que o navegador do visitante faz direto a APIs gratuitas
// (Photon no autocompletar de endereço, Open-Meteo para achar a cidade no mapa,
// Travelpayouts para achar o aeroporto no Radar).
// Elas continuam saindo do navegador, porque essas APIs limitam por IP: se passassem
// todas pelo servidor da Vercel, os visitantes dividiriam um IP só e seriam barrados antes.
// Depois de cada chamada, o navegador avisa /api/telemetry/api-call, que grava em api_calls.
import { BROWSER_PROVIDERS, endpointFromUrl, providerFromUrl } from "@/lib/apiProviders";

function report(payload: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/telemetry/api-call", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/telemetry/api-call", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
    }
  } catch {
    // o painel nunca atrapalha a página
  }
}

export async function trackedFetch(url: string, init?: RequestInit): Promise<Response> {
  const provider = providerFromUrl(url);
  if (typeof window === "undefined" || !(BROWSER_PROVIDERS as readonly string[]).includes(provider)) {
    return fetch(url, init);
  }
  const t0 = Date.now();
  try {
    const res = await fetch(url, init);
    report({ provider, endpoint: endpointFromUrl(url), success: res.ok, status_code: res.status, latency_ms: Date.now() - t0 });
    return res;
  } catch (err) {
    report({
      provider, endpoint: endpointFromUrl(url), success: false, status_code: null,
      latency_ms: Date.now() - t0, error_message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
