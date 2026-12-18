// R2a: nome de cada API externa, a partir do endereço chamado.
// É o nome que aparece em api_calls e em api_quota_limits (painel de cotas).
// Usado no servidor (apiGate.ts) e no navegador (browserApi.ts).

const HOSTS: Record<string, string> = {
  "api.geoapify.com": "geoapify",
  "api.opentripmap.com": "opentripmap",
  "api.travelpayouts.com": "travelpayouts",
  "autocomplete.travelpayouts.com": "travelpayouts-places",
  "www.travelpayouts.com": "travelpayouts-whereami", // R2e: origem pelo IP
  "economia.awesomeapi.com.br": "awesomeapi",
  "open.er-api.com": "exchangerate-api",
  "api.open-meteo.com": "open-meteo",
  "geocoding-api.open-meteo.com": "open-meteo",
  "archive-api.open-meteo.com": "open-meteo",
  "pt.wikipedia.org": "wikipedia",
  "pt.wikivoyage.org": "wikivoyage",
  "overpass-api.de": "overpass",
  "api.heigit.org": "openrouteservice",
  "api.openrouteservice.org": "openrouteservice",
  "photon.komoot.io": "photon",
  "secure.geonames.org": "geonames", // R2d: busca de destino
  "api.geonames.org": "geonames",
  "api.search.brave.com": "brave",
  "en.wikipedia.org": "wikipedia", // R6: foto do destino
  "commons.wikimedia.org": "wikimedia-commons", // R6: autor e licença da foto
  "api.met.no": "met-norway", // R6: previsão do tempo
  "power.larc.nasa.gov": "nasa-power", // R6: clima médio do mês
};

export function providerFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname;
    return HOSTS[host] ?? host;
  } catch {
    return "desconhecido";
  }
}

/** Host + caminho, sem a query (onde ficam as chaves). Ex.: api.geoapify.com/v2/places */
export function endpointFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`.slice(0, 200);
  } catch {
    return "desconhecido";
  }
}

/** APIs que o navegador do visitante chama direto e que o painel aceita registrar. */
export const BROWSER_PROVIDERS = ["photon", "open-meteo", "travelpayouts-places"] as const;
