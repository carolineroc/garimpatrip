// Etapa 3d: moedas do pacote.
// Regra: os campos de preço do banco (estimated_cost / final_cost) ficam SEMPRE em reais,
// porque é isso que o orçamento soma. Quando a pessoa digita em outra moeda, o valor
// original, a moeda e a cotação usada ficam nas colunas estimated_* / final_*
// (R2b; antes ficavam só em meta_details.fx_est / fx_fin, que ainda é gravado até a R2c).
// A cotação fica congelada: só é refeita se a pessoa editar o valor ou trocar a moeda.
import { WORLD_DESTINATIONS_CATALOG } from "@/lib/destinationsCatalog";
import { isDomesticTrip } from "@/lib/tripScope";
import type { PackageItem, Trip } from "@/types";

/** País (como aparece no catálogo de destinos) -> moeda local (ISO 4217). */
export const COUNTRY_CURRENCY: Record<string, string> = {
  "Afeganistão": "AFN", "Albânia": "ALL", "Alemanha": "EUR", "Andorra": "EUR", "Angola": "AOA",
  "Antígua e Barbuda": "XCD", "Argentina": "ARS", "Argélia": "DZD", "Armênia": "AMD", "Aruba": "AWG",
  "Arábia Saudita": "SAR", "Austrália": "AUD", "Azerbaijão": "AZN", "Bahamas": "BSD", "Bahrein": "BHD",
  "Bangladesh": "BDT", "Barbados": "BBD", "Belize": "BZD", "Benin": "XOF", "Bielorrússia": "BYN",
  "Bolívia": "BOB", "Botsuana": "BWP", "Brasil": "BRL", "Brunei": "BND", "Bulgária": "EUR",
  "Burkina Faso": "XOF", "Burundi": "BIF", "Butão": "BTN", "Bélgica": "EUR", "Bósnia": "BAM",
  "Cabo Verde": "CVE", "Camarões": "XAF", "Camboja": "KHR", "Canadá": "CAD", "Catar": "QAR",
  "Cazaquistão": "KZT", "Chade": "XAF", "Chile": "CLP", "China": "CNY", "Chipre": "EUR",
  "Colômbia": "COP", "Comores": "KMF", "Coreia do Norte": "KPW", "Coreia do Sul": "KRW",
  "Costa Rica": "CRC", "Costa do Marfim": "XOF", "Croácia": "EUR", "Cuba": "CUP", "Curaçao": "XCG",
  "Dinamarca": "DKK", "Djibuti": "DJF", "Dominica": "XCD", "Egito": "EGP", "El Salvador": "USD",
  "Emirados Árabes Unidos": "AED", "Equador": "USD", "Eritreia": "ERN", "Eslováquia": "EUR",
  "Eslovênia": "EUR", "Espanha": "EUR", "Essuatíni": "SZL", "Estados Unidos": "USD", "Estônia": "EUR",
  "Etiópia": "ETB", "Fiji": "FJD", "Filipinas": "PHP", "Finlândia": "EUR", "França": "EUR",
  "Gabão": "XAF", "Gana": "GHS", "Geórgia": "GEL", "Granada": "XCD", "Grécia": "EUR",
  "Guatemala": "GTQ", "Guiana": "GYD", "Guiana Francesa": "EUR", "Guiné": "GNF",
  "Guiné Equatorial": "XAF", "Guiné-Bissau": "XOF", "Gâmbia": "GMD", "Haiti": "HTG", "Holanda": "EUR",
  "Honduras": "HNL", "Hungria": "HUF", "Ilhas Marshall": "USD", "Ilhas Salomão": "SBD",
  "Indonésia": "IDR", "Iraque": "IQD", "Irlanda": "EUR", "Irã": "IRR", "Islândia": "ISK",
  "Israel": "ILS", "Itália": "EUR", "Iêmen": "YER", "Jamaica": "JMD", "Japão": "JPY",
  "Jordânia": "JOD", "Kosovo": "EUR", "Kuwait": "KWD", "Laos": "LAK", "Lesoto": "LSL",
  "Letônia": "EUR", "Libéria": "LRD", "Liechtenstein": "CHF", "Lituânia": "EUR", "Luxemburgo": "EUR",
  "Líbano": "LBP", "Líbia": "LYD", "Macedônia do Norte": "MKD", "Madagascar": "MGA", "Malawi": "MWK",
  "Maldivas": "MVR", "Mali": "XOF", "Malta": "EUR", "Malásia": "MYR", "Marrocos": "MAD",
  "Mauritânia": "MRU", "Maurício": "MUR", "Micronésia": "USD", "Moldávia": "MDL", "Mongólia": "MNT",
  "Montenegro": "EUR", "Moçambique": "MZN", "Myanmar": "MMK", "México": "MXN", "Mônaco": "EUR",
  "Namíbia": "NAD", "Nauru": "AUD", "Nepal": "NPR", "Nicarágua": "NIO", "Nigéria": "NGN",
  "Noruega": "NOK", "Nova Zelândia": "NZD", "Níger": "XOF", "Omã": "OMR", "Palau": "USD",
  "Palestina": "ILS", "Panamá": "USD", "Papua-Nova Guiné": "PGK", "Paquistão": "PKR",
  "Paraguai": "PYG", "Peru": "PEN", "Polinésia Francesa": "XPF", "Polônia": "PLN",
  "Porto Rico": "USD", "Portugal": "EUR", "Quirguistão": "KGS", "Quiribati": "AUD", "Quênia": "KES",
  "RD Congo": "CDF", "Reino Unido": "GBP", "Rep. Centro-Africana": "XAF",
  "República Dominicana": "DOP", "República Tcheca": "CZK", "República do Congo": "XAF",
  "Romênia": "RON", "Ruanda": "RWF", "Rússia": "RUB", "Samoa": "WST", "San Marino": "EUR",
  "Santa Lúcia": "XCD", "Seicheles": "SCR", "Senegal": "XOF", "Serra Leoa": "SLE",
  "Singapura": "SGD", "Somália": "SOS", "Sri Lanka": "LKR", "Sudão": "SDG", "Sudão do Sul": "SSP",
  "Suriname": "SRD", "Suécia": "SEK", "Suíça": "CHF", "São Cristóvão e Neves": "XCD",
  "São Tomé e Príncipe": "STN", "São Vicente e Granadinas": "XCD", "Sérvia": "RSD", "Síria": "SYP",
  "Tailândia": "THB", "Taiwan": "TWD", "Tajiquistão": "TJS", "Tanzânia": "TZS", "Timor-Leste": "USD",
  "Togo": "XOF", "Tonga": "TOP", "Trinidad e Tobago": "TTD", "Tunísia": "TND",
  "Turcomenistão": "TMT", "Turquia": "TRY", "Tuvalu": "AUD", "Ucrânia": "UAH", "Uganda": "UGX",
  "Uruguai": "UYU", "Uzbequistão": "UZS", "Vanuatu": "VUV", "Vaticano": "EUR", "Venezuela": "VES",
  "Vietnã": "VND", "Zimbábue": "ZWG", "Zâmbia": "ZMW", "África do Sul": "ZAR", "Áustria": "EUR",
  "Índia": "INR",
};

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const NORM_COUNTRIES: Record<string, string> = Object.fromEntries(
  Object.keys(COUNTRY_CURRENCY).map((c) => [norm(c), c]),
);

/** País do destino (mesma busca no catálogo usada pelo isDomesticTrip). */
export function destinationCountry(trip?: Pick<Trip, "destination_city" | "destination_iata"> | null): string | null {
  if (!trip) return null;
  const parts = String(trip.destination_city || "").split(",").map((p) => p.trim()).filter(Boolean);
  const city = norm(parts[0] || "");
  const code = String(trip.destination_iata || "").toUpperCase();
  for (const group of WORLD_DESTINATIONS_CATALOG) {
    for (const c of group.cities) {
      const sameCity = city && norm(c.name) === city;
      const sameCode = !city && code && c.code === code;
      if (sameCity || sameCode) {
        const country = String(c.subtitle || "").split(",").pop()?.trim() || "";
        if (country) return country;
      }
    }
  }
  // Ex.: "Orlando, Flórida, Estados Unidos" -> última parte
  for (let i = parts.length - 1; i >= 1; i--) {
    const hit = NORM_COUNTRIES[norm(parts[i])];
    if (hit) return hit;
  }
  return null;
}

/** Moeda local do destino; null quando é o Brasil ou não foi possível identificar. */
export function localCurrency(trip?: Pick<Trip, "destination_city" | "destination_iata"> | null): string | null {
  const country = destinationCountry(trip);
  const code = country ? COUNTRY_CURRENCY[country] : undefined;
  return code && code !== "BRL" ? code : null;
}

/** Moedas que a pessoa pode usar nos valores (no máximo 3: Real, Dólar e a moeda local). */
export function tripCurrencies(trip?: Pick<Trip, "destination_city" | "destination_iata"> | null): string[] {
  if (!trip || isDomesticTrip(trip)) return ["BRL"];
  const list = ["BRL", "USD"];
  const local = localCurrency(trip);
  if (local && !list.includes(local)) list.push(local);
  return list;
}

/** "USD" -> "dólar americano" (nome em português, pelo próprio navegador). */
export function currencyName(code: string): string {
  try {
    const dn = new Intl.DisplayNames(["pt-BR"], { type: "currency" });
    return dn.of(code) || code;
  } catch {
    return code;
  }
}

/** Formata um valor na moeda indicada (ex.: "US$ 80,00", "CLP 15.000"). */
export function formatMoney(value: number | null | undefined, code: string): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  try {
    return Number(value).toLocaleString("pt-BR", { style: "currency", currency: code, maximumFractionDigits: 2 });
  } catch {
    return `${code} ${Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
  }
}

/** Cotação em reais com casas suficientes para moedas "cheias de zeros". */
export function formatRateBRL(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "—";
  const digits = rate >= 1 ? 2 : rate >= 0.01 ? 4 : 6;
  return rate.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Valor original digitado em outra moeda (guardado em meta_details). */
export interface FxEntry {
  currency: string;
  amount: number;
  /** 1 unidade da moeda = rate reais (cotação usada no momento em que o valor foi digitado) */
  rate: number;
  /** data da cotação (AAAA-MM-DD) */
  at: string;
}

/** Cotações e moedas disponíveis no pacote (vem do PackageClient). */
export interface MoneyContext {
  currencies: string[];
  /** reais por 1 unidade da moeda; null = indisponível */
  rates: Record<string, number | null>;
}

export const BRL_ONLY: MoneyContext = { currencies: ["BRL"], rates: {} };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Lê o valor original de um campo de preço, se ele ainda corresponde ao valor em reais gravado. */
type FxItem = Pick<PackageItem,
  | "meta_details" | "estimated_cost" | "final_cost"
  | "estimated_currency" | "estimated_amount_original" | "estimated_fx_rate" | "estimated_fx_date"
  | "final_currency" | "final_amount_original" | "final_fx_rate" | "final_fx_date">;

/** R2b: valor original lido das colunas; null quando a linha ainda não tem as colunas preenchidas. */
function fxFromColumns(item: FxItem, which: "est" | "fin"): Partial<FxEntry> | null {
  const c = which === "est"
    ? { currency: item.estimated_currency, amount: item.estimated_amount_original, rate: item.estimated_fx_rate, at: item.estimated_fx_date }
    : { currency: item.final_currency, amount: item.final_amount_original, rate: item.final_fx_rate, at: item.final_fx_date };
  if (c.currency == null || c.amount == null || c.rate == null) return null;
  return { currency: String(c.currency).trim(), amount: Number(c.amount), rate: Number(c.rate), at: c.at ? String(c.at).slice(0, 10) : "" };
}

export function readFx(item: FxItem, which: "est" | "fin"): FxEntry | null {
  const meta = (item.meta_details ?? {}) as Record<string, unknown>;
  const raw = fxFromColumns(item, which) ?? (meta[which === "est" ? "fx_est" : "fx_fin"] as Partial<FxEntry> | undefined);
  if (!raw || typeof raw !== "object") return null;
  const { currency, amount, rate, at } = raw;
  if (typeof currency !== "string" || typeof amount !== "number" || typeof rate !== "number") return null;
  const brl = which === "est" ? item.estimated_cost : item.final_cost;
  if (brl === null || brl === undefined) return null;
  // se o valor em reais foi mudado por outro caminho, o original deixa de valer
  if (Math.abs(round2(amount * rate) - Number(brl)) > 0.02) return null;
  return { currency, amount, rate, at: typeof at === "string" ? at : "" };
}

export const todayISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Converte o valor digitado na moeda escolhida para reais. */
export function toBRL(
  amount: number | null,
  currency: string,
  rates: Record<string, number | null>,
): { brl: number | null; fx: FxEntry | null } | { error: string } {
  if (amount === null) return { brl: null, fx: null };
  if (currency === "BRL") return { brl: amount, fx: null };
  const rate = rates[currency];
  if (!rate || !Number.isFinite(rate)) {
    return { error: `Cotação de ${currencyName(currency)} indisponível agora. Tente de novo em instantes ou digite o valor em reais.` };
  }
  return { brl: round2(amount * rate), fx: { currency, amount, rate, at: todayISO() } };
}

/** meta_details com o valor original atualizado (ou removido, quando o valor é em reais). */
/** R2b: colunas do valor original (todas vazias quando o valor é em reais). */
export function fxColumns(which: "est" | "fin", fx: FxEntry | null): Partial<PackageItem> {
  const p = which === "est" ? "estimated" : "final";
  return {
    [`${p}_currency`]: fx?.currency ?? null,
    [`${p}_amount_original`]: fx?.amount ?? null,
    [`${p}_fx_rate`]: fx?.rate ?? null,
    [`${p}_fx_date`]: fx?.at || null,
  } as Partial<PackageItem>;
}

export function withFx(meta: Record<string, unknown>, which: "est" | "fin", fx: FxEntry | null): Record<string, unknown> {
  const key = which === "est" ? "fx_est" : "fx_fin";
  const next = { ...meta };
  if (fx) next[key] = fx;
  else delete next[key];
  return next;
}
