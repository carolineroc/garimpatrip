// Todos os endereços de sites e APIs de terceiros usados pelo site, como constantes.
// R6 criou o arquivo; R6b trouxe para cá os links que estavam espalhados pelo código.
// Regra: link novo de terceiro entra aqui e o código usa a constante.
// Os parâmetros de cada busca (?q=..., ?partner=...) continuam no código que monta o link.
// Nada aqui é segredo: as chaves (quando existem) continuam só no .env.local e na Vercel.
// O robô em Python (data-pipeline) tem o seu próprio arquivo: data-pipeline/external_urls.py.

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

// ---------------------------------------------------------------------------
// APIs (o servidor ou o navegador busca dados)
// ---------------------------------------------------------------------------
/** Google: tela de login (OAuth). */
export const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
/** Google: troca do código de login pelo token (OAuth). */
export const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
/** Geoapify: endereço/lugar -> coordenadas (chave GEOAPIFY_API_KEY). */
export const GEOAPIFY_GEOCODE_SEARCH_URL = "https://api.geoapify.com/v1/geocode/search";
/** Geoapify: coordenadas -> endereço. */
export const GEOAPIFY_GEOCODE_REVERSE_URL = "https://api.geoapify.com/v1/geocode/reverse";
/** Geoapify: hotéis, restaurantes e pontos perto de um lugar. */
export const GEOAPIFY_PLACES_URL = "https://api.geoapify.com/v2/places";
/** Open-Meteo: cidade -> coordenadas (grátis só para uso não comercial; rever no futuro). */
export const OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
/** Open-Meteo: previsão do tempo (rota /api/weather, sem uso hoje). */
export const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
/** Photon (Komoot): sugestões de endereço no Meu Pacote. */
export const PHOTON_API_URL = "https://photon.komoot.io/api/";
/** OpenRouteService: rota a pé com relevo. */
export const OPENROUTESERVICE_WALKING_URL = "https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson";
/** Overpass (OpenStreetMap): barcos e pontos do mapa. */
export const OVERPASS_API_URL = "https://overpass-api.de/api/interpreter";
/** OpenTripMap: coordenadas da cidade. */
export const OPENTRIPMAP_GEONAME_URL = "https://api.opentripmap.com/0.1/en/places/geoname";
/** OpenTripMap: atrações num raio. */
export const OPENTRIPMAP_RADIUS_URL = "https://api.opentripmap.com/0.1/en/places/radius";
/** Travelpayouts: preços de voos por data (chave TRAVELPAYOUTS_TOKEN). */
export const TRAVELPAYOUTS_PRICES_FOR_DATES_URL = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates";
/** R7: Travelpayouts: menor tarifa por mês de uma rota (group_by=month; chave TRAVELPAYOUTS_TOKEN). */
export const TRAVELPAYOUTS_GROUPED_PRICES_URL = "https://api.travelpayouts.com/aviasales/v3/grouped_prices";
/** R7: Travelpayouts: lista pública de cidades com nome em português (sem chave). */
export const TRAVELPAYOUTS_CITIES_PT_URL = "https://api.travelpayouts.com/data/pt/cities.json";
/** R7: Travelpayouts: lista pública de países com nome em português (sem chave). */
export const TRAVELPAYOUTS_COUNTRIES_PT_URL = "https://api.travelpayouts.com/data/pt/countries.json";
/** Travelpayouts: cidade -> aeroporto (IATA). */
export const TRAVELPAYOUTS_AUTOCOMPLETE_URL = "https://autocomplete.travelpayouts.com/places2";
/** Travelpayouts: cidade aproximada pelo IP (origem automática). */
export const TRAVELPAYOUTS_WHEREAMI_URL = "https://www.travelpayouts.com/whereami";
/** Wikivoyage em português: guias de viagem. */
export const WIKIVOYAGE_PT_API_URL = "https://pt.wikivoyage.org/w/api.php";
/** Brave Search: resultados de busca (chave BRAVE_SEARCH_API_KEY). */
export const BRAVE_SEARCH_API_URL = "https://api.search.brave.com/res/v1/web/search";
/** AwesomeAPI: cotações em reais (ex.: .../last/USD-BRL). */
export const AWESOMEAPI_LAST_URL = "https://economia.awesomeapi.com.br/last/";
/** ExchangeRate-API: cotações (ex.: .../latest/BRL). Plano grátis exige o crédito na tela. */
export const EXCHANGE_RATE_API_LATEST_URL = "https://open.er-api.com/v6/latest/";

// ---------------------------------------------------------------------------
// Scripts e imagens de mapa
// ---------------------------------------------------------------------------
/** Leaflet (biblioteca do mapa do dia): estilo. */
export const LEAFLET_CSS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
/** Leaflet: script. */
export const LEAFLET_JS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
/** OpenStreetMap: imagens do mapa. */
export const OSM_TILES_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
/** OpenTopoMap: imagens do mapa com relevo. */
export const OPENTOPOMAP_TILES_URL = "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png";
/** Travelpayouts: script de afiliados (desligado no layout). */
export const TP_EMBED_SCRIPT_URL = "https://tp-em.com/NTk2MzMw.js";

// ---------------------------------------------------------------------------
// Créditos e páginas de fonte
// ---------------------------------------------------------------------------
/** Crédito obrigatório do OpenStreetMap. */
export const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";
/** R7b: crédito obrigatório da OpenRouteService (subidas e descidas a pé). */
export const OPENROUTESERVICE_CREDIT_URL = "https://openrouteservice.org/";
/** Crédito do OpenTopoMap. */
export const OPENTOPOMAP_URL = "https://opentopomap.org";
/** Crédito obrigatório da ExchangeRate-API. */
export const EXCHANGERATE_API_CREDIT_URL = "https://www.exchangerate-api.com";
/** Wikimedia Commons (quando a foto não tem página própria). */
export const WIKIMEDIA_COMMONS_URL = "https://commons.wikimedia.org/";
/** Wikivoyage: página do guia (link 'ler mais'). */
export const WIKIVOYAGE_PT_PAGE_URL = "https://pt.wikivoyage.org/wiki/";

// ---------------------------------------------------------------------------
// Links que o visitante abre (busca nos parceiros)
// ---------------------------------------------------------------------------
/** Google Voos. */
export const GOOGLE_FLIGHTS_URL = "https://www.google.com/travel/flights";
/** Google Maps: busca de lugar. */
export const GOOGLE_MAPS_SEARCH_URL = "https://www.google.com/maps/search/";
/** Google Maps: rota. */
export const GOOGLE_MAPS_DIR_URL = "https://www.google.com/maps/dir/";
/** Google: busca. */
export const GOOGLE_SEARCH_URL = "https://www.google.com/search";
/** Brave: busca. */
export const BRAVE_SEARCH_URL = "https://search.brave.com/search";
/** DuckDuckGo: busca. */
export const DUCKDUCKGO_SEARCH_URL = "https://duckduckgo.com/";
/** YouTube: busca. */
export const YOUTUBE_SEARCH_URL = "https://www.youtube.com/results";
/** Booking: busca de hospedagem. */
export const BOOKING_SEARCH_URL = "https://www.booking.com/searchresults.pt-br.html";
/** GetYourGuide: busca de passeios. */
export const GETYOURGUIDE_SEARCH_URL = "https://www.getyourguide.com.br/s/";
/** Civitatis: busca de passeios. */
export const CIVITATIS_SEARCH_URL = "https://www.civitatis.com/br/busca";
/** Viator: busca de passeios. */
export const VIATOR_SEARCH_URL = "https://www.viator.com/searchResults/all";
/** Tripadvisor: busca. */
export const TRIPADVISOR_SEARCH_URL = "https://www.tripadvisor.com.br/Search";
/** Rome2Rio: como chegar (origem/destino no fim). */
export const ROME2RIO_MAP_URL = "https://www.rome2rio.com/pt/map/";
/** Aviasales: link do voo encontrado. */
export const AVIASALES_URL = "https://www.aviasales.com";
/** Aviasales: busca de voos. */
export const AVIASALES_SEARCH_URL = "https://www.aviasales.com/search/";
/** OpenStreetMap: ver ponto no mapa. */
export const OSM_URL = "https://www.openstreetmap.org/";
/** OpenStreetMap: busca. */
export const OSM_SEARCH_URL = "https://www.openstreetmap.org/search";
/** OpenStreetMap: rota a pé. */
export const OSM_DIRECTIONS_URL = "https://www.openstreetmap.org/directions";
/** ClickBus (ônibus). */
export const CLICKBUS_URL = "https://www.clickbus.com.br";
/** DeÔnibus. */
export const DEONIBUS_URL = "https://deonibus.com";
/** Buser. */
export const BUSER_URL = "https://www.buser.com.br";
/** FlixBus Brasil. */
export const FLIXBUS_BR_URL = "https://www.flixbus.com.br";
/** FlixBus internacional. */
export const FLIXBUS_GLOBAL_URL = "https://global.flixbus.com";
/** Omio (trem e ônibus fora do Brasil). */
export const OMIO_URL = "https://www.omio.com.br";
/** Anvisa: certificado internacional de vacinação. */
export const ANVISA_VACINACAO_URL = "https://www.gov.br/anvisa/pt-br/assuntos/paf/certificado-internacional-de-vacinacao";

// ---------------------------------------------------------------------------
// Afiliados (o código de parceiro fica no affiliates.ts)
// ---------------------------------------------------------------------------
/** Tiqets. */
export const TIQETS_URL = "https://www.tiqets.com/";
/** Klook. */
export const KLOOK_URL = "https://www.klook.com/";
/** Go City. */
export const GOCITY_URL = "https://gocity.com/";
/** Airalo (eSIM). */
export const AIRALO_URL = "https://www.airalo.com/";
/** Yesim (eSIM). */
export const YESIM_URL = "https://yesim.app/";
/** Kiwitaxi (transfer). */
export const KIWITAXI_URL = "https://kiwitaxi.com/";
/** Radical Storage (guarda-volumes). */
export const RADICALSTORAGE_URL = "https://radicalstorage.com/";
/** AirHelp. */
export const AIRHELP_URL = "https://www.airhelp.com/";
