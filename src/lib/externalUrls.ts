// R6: endereços de APIs de terceiros que não pedem chave nem cadastro.
// Ficam todos aqui, como constantes, para achar e trocar num lugar só.
// Os links antigos do site ainda estão espalhados pelo código e vão passar para cá aos poucos.
// Nada aqui é segredo: as chaves (quando existem) continuam só no .env.local e na Vercel.

/** Identificação do site nos pedidos. A MET Norway exige nome do app e um contato. */
export const GARIMPATRIP_USER_AGENT = "GarimpaTrip/1.0 (+https://garimpatrip.com.br; contato@garimpatrip.com.br)";

/** MET Norway (Instituto de Meteorologia da Noruega): previsão de até 9 dias. Grátis, inclusive uso comercial (CC BY 4.0). */
export const MET_NORWAY_FORECAST_URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
export const MET_NORWAY_CREDIT_URL = "https://www.met.no/en";

/** NASA POWER: clima médio de cada mês (2001–2025). Grátis, domínio público. */
export const NASA_POWER_CLIMATOLOGY_URL = "https://power.larc.nasa.gov/api/temporal/climatology/point";
export const NASA_POWER_CREDIT_URL = "https://power.larc.nasa.gov/";

/** Wikipédia (português e inglês): foto principal e coordenadas da página do destino. */
export const WIKIPEDIA_API_URL: Record<"pt" | "en", string> = {
  pt: "https://pt.wikipedia.org/w/api.php",
  en: "https://en.wikipedia.org/w/api.php",
};

/** Wikimedia Commons: autor e licença da foto. */
export const WIKIMEDIA_COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";

/** GeoNames: fuso horário pelas coordenadas e busca de lugar (o usuário fica em GEONAMES_USERNAME). */
export const GEONAMES_TIMEZONE_URL = "https://secure.geonames.org/timezoneJSON";
export const GEONAMES_SEARCH_URL = "https://secure.geonames.org/searchJSON";
