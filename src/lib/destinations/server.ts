// R6: preenche a tabela destinations (uma linha por lugar) e devolve a linha.
// Usado na criação da viagem e quando o Meu Pacote abre uma viagem ainda sem destino ligado.
//   1. Procura o lugar na tabela (nome + coordenadas, ou nome + país). Achou: não gasta API nenhuma.
//   2. Não achou: pergunta ao GeoNames o fuso e o país (1 crédito).
//   3. Busca a foto na Wikipédia (português, depois inglês) e o autor/licença no Wikimedia Commons.
//   4. Grava a linha. A mesma linha serve para todas as viagens e pessoas que forem para o mesmo lugar.
// Só o servidor grava em destinations (chave service_role); o navegador só lê.
import "server-only";
import { apiFetch } from "@/lib/apiGate";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { COUNTRY_CURRENCY } from "@/lib/currency";
import {
  GARIMPATRIP_USER_AGENT,
  GEONAMES_SEARCH_URL,
  GEONAMES_TIMEZONE_URL,
  WIKIMEDIA_COMMONS_API_URL,
  WIKIPEDIA_API_URL,
} from "@/lib/externalUrls";
import { distanceKm, placeNameFromLabel, countryFromLabel, countryNamePt, stripHtml } from "@/lib/destinations/shared";
import type { Destination } from "@/types";

const HEADERS = { "User-Agent": GARIMPATRIP_USER_AGENT, Accept: "application/json" };
const NEAR_KM = 60; // mesmo lugar se estiver a até 60 km
const PHOTO_MAX_KM = 150; // a página da Wikipédia precisa estar perto do lugar

export interface ResolveInput {
  label: string;
  lat?: number | null;
  lon?: number | null;
  iata?: string | null;
}

const COLUMNS =
  "id,name,country,country_code,iata,latitude,longitude,timezone,currency,photo_url,photo_source,photo_credit,photo_page_url";

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export async function resolveDestination(input: ResolveInput): Promise<Destination | null> {
  const name = placeNameFromLabel(input.label);
  if (name.length < 2) return null;
  const countryHint = countryFromLabel(input.label);
  let lat = num(input.lat);
  let lon = num(input.lon);
  if (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) lat = null;
  if (lon !== null && (!Number.isFinite(lon) || Math.abs(lon) > 180)) lon = null;
  const iata = input.iata && /^[A-Za-z]{3}$/.test(input.iata) ? input.iata.toUpperCase() : null;

  const admin = getSupabaseAdmin();

  // 1. Já existe?
  const existing = admin ? await findExisting(admin, name, lat, lon, countryHint) : null;
  if (existing) {
    if (!existing.photo_url && admin) await refreshPhoto(admin, existing);
    return existing;
  }

  // 2. Fuso e país pelo GeoNames
  const geo = await geoLookup(name, input.label, lat, lon);
  if (!geo) return null;
  const country = countryHint && !geo.countryName ? countryHint : geo.countryName || countryHint || "";
  if (!country) return null;

  // Pode já existir com o mesmo nome e país (ex.: escolhido de outro jeito na busca)
  if (admin) {
    const again = await findExisting(admin, name, null, null, country);
    if (again) return again;
  }

  // 3. Foto
  const photo = await findPhoto(name, geo.lat, geo.lon);

  const row = {
    name,
    country,
    country_code: geo.countryCode || null,
    iata,
    latitude: geo.lat,
    longitude: geo.lon,
    timezone: geo.timezone,
    currency: COUNTRY_CURRENCY[country] ?? null,
    photo_url: photo?.url ?? null,
    photo_source: photo ? "wikipedia" : null,
    photo_credit: photo?.credit ?? null,
    photo_page_url: photo?.pageUrl ?? null,
    photo_fetched_at: new Date().toISOString(),
  };

  // 4. Grava (sem a chave do servidor, devolve sem gravar: a faixa aparece, mas a viagem não fica ligada)
  if (!admin) return { id: "", ...row } as Destination;
  const { data, error } = await admin.from("destinations").insert(row).select(COLUMNS).single();
  if (error) {
    if (error.code === "23505") return findExisting(admin, name, null, null, country);
    console.error("destinations: não foi possível gravar", error.message);
    return null;
  }
  return data as Destination;
}

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

async function findExisting(
  admin: Admin,
  name: string,
  lat: number | null,
  lon: number | null,
  country: string | null,
): Promise<Destination | null> {
  const { data, error } = await admin
    .from("destinations")
    .select(COLUMNS)
    .ilike("name", name.replace(/[\\%_]/g, (c) => `\\${c}`))
    .limit(20);
  if (error || !data?.length) return null;
  const rows = data as Destination[];
  if (lat !== null && lon !== null) {
    const near = rows.find(
      (r) => r.latitude != null && r.longitude != null && distanceKm(lat, lon, Number(r.latitude), Number(r.longitude)) <= NEAR_KM,
    );
    if (near) return near;
    return null; // mesmo nome, outro lugar (ex.: Ilha Grande RJ x PI)
  }
  if (country) {
    const c = country.toLowerCase();
    return rows.find((r) => r.country.toLowerCase() === c) ?? null;
  }
  return rows.length === 1 ? rows[0] : null;
}

interface GeoInfo {
  lat: number;
  lon: number;
  timezone: string | null;
  countryName: string | null;
  countryCode: string | null;
}

async function geoLookup(name: string, label: string, lat: number | null, lon: number | null): Promise<GeoInfo | null> {
  const user = process.env.GEONAMES_USERNAME;
  if (!user) {
    console.warn("GEONAMES_USERNAME não configurado: o destino fica sem fuso e sem foto.");
    return null;
  }
  try {
    if (lat !== null && lon !== null) {
      // Coordenadas da lista: só falta o fuso e o país
      const qs = new URLSearchParams({ lat: String(lat), lng: String(lon), username: user });
      const res = await apiFetch(`${GEONAMES_TIMEZONE_URL}?${qs}`, { headers: HEADERS, next: { revalidate: 86400 } }, { destination: name });
      if (!res.ok) return null;
      const d = await res.json();
      if (d?.status) {
        console.error(`GeoNames timezone: ${d.status.message}`);
        return null;
      }
      const code = d?.countryCode ? String(d.countryCode) : null;
      return { lat, lon, timezone: d?.timezoneId ?? null, countryCode: code, countryName: code ? countryNamePt(code) : null };
    }
    // Sem coordenadas (viagens antigas ou texto digitado): busca o lugar pelo texto
    const qs = new URLSearchParams({
      q: label.replace(/\s*\([^)]*\)/g, "").trim() || name,
      maxRows: "1",
      lang: "pt",
      orderby: "relevance",
      isNameRequired: "true",
      style: "FULL",
      username: user,
    });
    for (const fc of ["P", "T", "L", "H", "A"]) qs.append("featureClass", fc);
    const res = await apiFetch(`${GEONAMES_SEARCH_URL}?${qs}`, { headers: HEADERS, next: { revalidate: 86400 } }, { destination: name });
    if (!res.ok) return null;
    const d = await res.json();
    const g = Array.isArray(d?.geonames) ? d.geonames[0] : null;
    if (!g) return null;
    const code = g.countryCode ? String(g.countryCode) : null;
    return {
      lat: Number(g.lat),
      lon: Number(g.lng),
      timezone: g.timezone?.timeZoneId ?? null,
      countryCode: code,
      countryName: code ? countryNamePt(code) : g.countryName ?? null,
    };
  } catch (err) {
    console.error("GeoNames (destino):", err instanceof Error ? err.message : err);
    return null;
  }
}

interface Photo {
  url: string;
  credit: string;
  pageUrl: string | null;
}

export async function findPhoto(name: string, lat: number, lon: number): Promise<Photo | null> {
  // 1. Página com o nome do lugar (português, depois inglês). Se a página tiver coordenadas,
  //    precisa estar perto; páginas de desambiguação ("Ilha Grande" tem várias) ficam de fora.
  for (const lang of ["pt", "en"] as const) {
    try {
      const qs = new URLSearchParams({
        action: "query",
        format: "json",
        formatversion: "2",
        redirects: "1",
        prop: "pageimages|coordinates|pageprops",
        piprop: "name",
        pilicense: "free",
        ppprop: "disambiguation",
        titles: name,
      });
      const res = await apiFetch(`${WIKIPEDIA_API_URL[lang]}?${qs}`, { headers: HEADERS, next: { revalidate: 2592000 } }, { destination: name });
      if (!res.ok) continue;
      const d = await res.json();
      const page = d?.query?.pages?.[0];
      if (!page || page.missing || page.pageprops?.disambiguation !== undefined || !isPhoto(page.pageimage)) continue;
      const c = page.coordinates?.[0];
      if (c && distanceKm(lat, lon, Number(c.lat), Number(c.lon)) > PHOTO_MAX_KM) continue;
      const info = await imageInfo(page.pageimage, name);
      if (info) return info;
    } catch (err) {
      console.error(`Foto do destino (${lang}):`, err instanceof Error ? err.message : err);
    }
  }
  // 2. Páginas da Wikipédia a até 10 km das coordenadas, com o nome do lugar no título
  //    (ex.: "Parque Estadual da Ilha Grande" para Ilha Grande, RJ)
  try {
    const qs = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "geosearch",
      ggscoord: `${lat}|${lon}`,
      ggsradius: "10000",
      ggslimit: "20",
      prop: "pageimages",
      piprop: "name",
      pilicense: "free",
    });
    const res = await apiFetch(`${WIKIPEDIA_API_URL.pt}?${qs}`, { headers: HEADERS, next: { revalidate: 2592000 } }, { destination: name });
    if (res.ok) {
      const d = await res.json();
      const pages: { title: string; pageimage?: string; index?: number }[] = d?.query?.pages ?? [];
      const key = normalize(name);
      const hit = pages
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .find((p) => isPhoto(p.pageimage) && normalize(p.title).includes(key));
      if (hit?.pageimage) return imageInfo(hit.pageimage, name);
    }
  } catch (err) {
    console.error("Foto do destino (perto):", err instanceof Error ? err.message : err);
  }
  return null;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Fica de fora o que não é foto: mapas, bandeiras, brasões e desenhos. */
function isPhoto(file?: string | null): file is string {
  if (!file) return false;
  if (!/\.(jpe?g|webp)$/i.test(file)) return false;
  return !/(map|mapa|locator|location|localiza|flag|bandeira|bras[aã]o|coat_of_arms|logo|seal)/i.test(file);
}

async function imageInfo(file: string, name: string): Promise<Photo | null> {
  const qs = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "1600",
    iiextmetadatafilter: "Artist|LicenseShortName",
    titles: `File:${file}`,
  });
  const res = await apiFetch(`${WIKIMEDIA_COMMONS_API_URL}?${qs}`, { headers: HEADERS, next: { revalidate: 2592000 } }, { destination: name });
  if (!res.ok) return null;
  const d = await res.json();
  const ii = d?.query?.pages?.[0]?.imageinfo?.[0];
  const url = ii?.thumburl || ii?.url;
  if (!url) return null;
  const artist = stripHtml(ii?.extmetadata?.Artist?.value || "") || "Autor desconhecido";
  const license = stripHtml(ii?.extmetadata?.LicenseShortName?.value || "");
  return {
    url,
    credit: [artist, license].filter(Boolean).join(" · ").slice(0, 200),
    pageUrl: ii?.descriptionurl ?? null,
  };
}

async function refreshPhoto(admin: Admin, dest: Destination) {
  if (dest.latitude == null || dest.longitude == null) return;
  // tenta de novo no máximo 1 vez por semana
  const { data } = await admin.from("destinations").select("photo_fetched_at").eq("id", dest.id).single();
  const last = data?.photo_fetched_at ? Date.parse(data.photo_fetched_at) : 0;
  if (Date.now() - last < 7 * 86400000) return;
  const photo = await findPhoto(dest.name, Number(dest.latitude), Number(dest.longitude));
  const patch = {
    photo_fetched_at: new Date().toISOString(),
    ...(photo ? { photo_url: photo.url, photo_source: "wikipedia", photo_credit: photo.credit, photo_page_url: photo.pageUrl } : {}),
  };
  await admin.from("destinations").update(patch).eq("id", dest.id);
  if (photo) Object.assign(dest, { photo_url: photo.url, photo_source: "wikipedia", photo_credit: photo.credit, photo_page_url: photo.pageUrl });
}
