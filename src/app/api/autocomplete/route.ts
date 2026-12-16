import { NextResponse } from "next/server";
import { apiFetch, QuotaBlockedError } from "@/lib/apiGate";
import aliasesData from "@/data/destination_aliases.json";

export interface PlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  code: string;
  type: "city" | "airport";
  label: string;
  lat?: number;
  lon?: number;
  /** R2d: tipo do lugar mostrado na lista (Cidade, Ilha, Praia, Parque...) */
  kind?: string;
}

interface DestinationAlias {
  keywords: string[];
  name: string;
  subtitle: string;
  code: string;
  label: string;
  lat?: number;
  lon?: number;
}

const QUICK_IATA: Record<
  string,
  { name: string; subtitle: string; code: string }
> = {
  GRU: {
    name: "São Paulo (Guarulhos)",
    subtitle: "São Paulo, Brasil",
    code: "GRU",
  },
  CGH: {
    name: "São Paulo (Congonhas)",
    subtitle: "São Paulo, Brasil",
    code: "CGH",
  },
  VCP: {
    name: "Campinas (Viracopos)",
    subtitle: "São Paulo, Brasil",
    code: "VCP",
  },
  GIG: {
    name: "Rio de Janeiro (Galeão)",
    subtitle: "Rio de Janeiro, Brasil",
    code: "GIG",
  },
  SDU: {
    name: "Rio de Janeiro (Santos Dumont)",
    subtitle: "Rio de Janeiro, Brasil",
    code: "SDU",
  },
  SSA: { name: "Salvador", subtitle: "Bahia, Brasil", code: "SSA" },
  BSB: { name: "Brasília", subtitle: "Distrito Federal, Brasil", code: "BSB" },
  FOR: { name: "Fortaleza", subtitle: "Ceará, Brasil", code: "FOR" },
  REC: { name: "Recife", subtitle: "Pernambuco, Brasil", code: "REC" },
  POA: {
    name: "Porto Alegre",
    subtitle: "Rio Grande do Sul, Brasil",
    code: "POA",
  },
  CWB: { name: "Curitiba", subtitle: "Paraná, Brasil", code: "CWB" },
  FLN: {
    name: "Florianópolis",
    subtitle: "Santa Catarina, Brasil",
    code: "FLN",
  },
  CNF: {
    name: "Belo Horizonte (Confins)",
    subtitle: "Minas Gerais, Brasil",
    code: "CNF",
  },
  BYO: {
    name: "Bonito (Regional)",
    subtitle: "Mato Grosso do Sul, Brasil",
    code: "BYO",
  },
  CGR: {
    name: "Campo Grande",
    subtitle: "Mato Grosso do Sul, Brasil",
    code: "CGR",
  },
  PNZ: { name: "Petrolina", subtitle: "Pernambuco, Brasil", code: "PNZ" },
  SJO: { name: "San José", subtitle: "San José, Costa Rica", code: "SJO" },
  BUE: {
    name: "Buenos Aires",
    subtitle: "Buenos Aires, Argentina",
    code: "BUE",
  },
  SCL: {
    name: "Santiago",
    subtitle: "Região Metropolitana, Chile",
    code: "SCL",
  },
};

function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const term = (searchParams.get("term") ?? "").trim();

  if (term.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const upper = term.toUpperCase();
  const normTerm = normalizeText(term);
  const results: PlaceSuggestion[] = [];
  const seen = new Set<string>();

  // 1. Sigla IATA direta digitada pelo usuário (ex: GRU, SSA, MCO)
  if (QUICK_IATA[upper]) {
    const q = QUICK_IATA[upper];
    results.push({
      id: `iata-${q.code}`,
      name: q.name,
      subtitle: q.subtitle,
      code: q.code,
      type: "airport",
      label: `${q.name}, ${q.subtitle} (${q.code})`,
    });
    seen.add(q.name.toLowerCase());
  }

  // 2. Apelidos e pontos turísticos (ex: Disney, Beto Carrero, Jalapão)
  const aliases = (aliasesData as DestinationAlias[]) || [];
  for (const alias of aliases) {
    const matched = alias.keywords.some((kw) => {
      const normKw = normalizeText(kw);
      return (
        normKw === normTerm ||
        normKw.includes(normTerm) ||
        normTerm.includes(normKw)
      );
    });

    if (matched) {
      const dedupeKey = alias.label.toLowerCase();
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        results.push({
          id: `alias-${alias.label}`,
          name: alias.name,
          subtitle: alias.subtitle,
          code: alias.code,
          type: "city",
          label: alias.label,
          lat: alias.lat,
          lon: alias.lon,
        });
      }
    }
  }

  // 3. R2d: lugares via GeoNames (cidades, distritos, ilhas, praias, serras, parques, lagos...).
  //    Passa pelo servidor (apiGate): conta na cota e bloqueia em 90% (900/hora ou 9.000/dia).
  //    A mesma busca fica 1 dia no cache e não gasta crédito de novo.
  let notice: string | undefined;
  const geonamesUser = process.env.GEONAMES_USERNAME;
  if (!geonamesUser) {
    console.warn("GEONAMES_USERNAME não configurado: a busca de destino mostra só siglas e apelidos.");
  } else {
    try {
      const params = new URLSearchParams({
        name_startsWith: term,
        maxRows: "30",
        lang: "pt",
        countryBias: "BR",
        orderby: "relevance",
        isNameRequired: "true",
        style: "MEDIUM",
        username: geonamesUser,
      });
      for (const fc of GEONAMES_CLASSES) params.append("featureClass", fc);
      const url = `https://secure.geonames.org/searchJSON?${params.toString()}`;
      const res = await apiFetch(
        url,
        {
          headers: { "User-Agent": "GarimpaTrip/1.0", Accept: "application/json" },
          next: { revalidate: 86400 },
        },
        { destination: term },
      );

      if (res.ok) {
        const data = await res.json();
        // O GeoNames responde erro com HTTP 200 e um campo "status"
        if (data?.status) {
          const code = Number(data.status.value);
          console.error(`GeoNames: ${data.status.message} (código ${code})`);
          if (code === 18 || code === 19 || code === 20) notice = AVISO_LIMITE;
        }
        const items: GeoNamesItem[] = Array.isArray(data?.geonames) ? data.geonames : [];

        for (const item of items) {
          const kind = geonamesKind(item.fcl, item.fcode);
          if (!kind || !item.name) continue;

          const name = item.name;
          const state = item.adminName1 || "";
          const country = item.countryName || "";
          const countryCode = item.countryCode || "";
          const subtitle = [state, country].filter(Boolean).join(", ");
          const label = subtitle ? `${name}, ${subtitle}` : name;

          const dedupeKey = `${name.toLowerCase()}_${state.toLowerCase()}_${countryCode.toLowerCase()}`;
          if (seen.has(dedupeKey) || seen.has(label.toLowerCase())) continue;
          seen.add(dedupeKey);

          results.push({
            id: `gn-${item.geonameId}`,
            name,
            subtitle,
            code: countryCode,
            type: "city",
            label,
            lat: Number(item.lat),
            lon: Number(item.lng),
            kind,
          });

          if (results.length >= 8) break;
        }
      }
    } catch (err) {
      if (err instanceof QuotaBlockedError) {
        notice = AVISO_LIMITE;
      } else {
        console.error("Erro no autocomplete GeoNames:", err);
      }
    }
  }

  return NextResponse.json(notice ? { results, notice } : { results });
}

// -----------------------------------------------------------------------------
// R2d: GeoNames
// -----------------------------------------------------------------------------
interface GeoNamesItem {
  geonameId: number;
  name: string;
  adminName1?: string;
  countryName?: string;
  countryCode?: string;
  lat: string;
  lng: string;
  fcl: string;
  fcode: string;
}

const AVISO_LIMITE =
  "A busca de lugares chegou ao limite desta hora. Tente de novo em alguns minutos.";

// P = cidades e vilas, T = relevo (ilhas, praias, serras...), L = parques e regiões, H = água
const GEONAMES_CLASSES = ["P", "T", "L", "H"];

// Cidades e vilas que não existem mais ficam de fora
const PPL_FORA = new Set(["PPLH", "PPLQ", "PPLW", "PPLCH"]);

// Só estes tipos de relevo, parque e água entram (o resto, como riachos e poços, fica de fora)
const GEONAMES_KINDS: Record<string, string> = {
  ISL: "Ilha", ISLS: "Ilhas", ISLET: "Ilhota", ATOL: "Atol", ARCH: "Arquipélago",
  BCH: "Praia", BCHS: "Praias",
  MT: "Montanha", MTS: "Serra", RDGE: "Serra", PK: "Pico", PKS: "Picos",
  HLL: "Morro", HLLS: "Morros", PLAT: "Chapada", MESA: "Chapada",
  DUNE: "Dunas", CNYN: "Cânion", VAL: "Vale", CAPE: "Cabo", PEN: "Península",
  VLC: "Vulcão", GLCR: "Geleira", DSRT: "Deserto",
  PRK: "Parque", RESN: "Reserva natural", RESV: "Reserva", RES: "Reserva",
  RESF: "Reserva florestal", RESW: "Reserva de vida selvagem",
  RGN: "Região", AREA: "Região",
  LK: "Lago", LKS: "Lagos", LGN: "Lagoa", LGNS: "Lagoas",
  FLLS: "Cachoeira", BAY: "Baía", COVE: "Enseada",
};

function geonamesKind(fcl: string, fcode: string): string | null {
  if (fcl === "P") {
    if (PPL_FORA.has(fcode)) return null;
    return fcode === "PPLX" ? "Bairro" : "Cidade";
  }
  return GEONAMES_KINDS[fcode] ?? null;
}
