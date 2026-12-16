// Etapa 2c4: a viagem é nacional (Brasil)? Usado para recolher o Câmbio.
// R2c: o país do destino sai do catálogo de destinos. O nome é comparado sem o
// que está entre parênteses ("Bali" = "Bali (Denpasar)"). Se o nome não bater,
// vale o código do aeroporto (DPS), desde que ele aponte para um país só.
import { WORLD_DESTINATIONS_CATALOG } from "@/lib/destinationsCatalog";
import type { Trip } from "@/types";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const withoutParens = (s: string) => s.replace(/\s*\([^)]*\)/g, "");
const countryOf = (subtitle?: string) => String(subtitle || "").split(",").pop()?.trim() || "";

/** País do destino segundo o catálogo (ex.: "Indonésia"); null quando não está no catálogo. */
export function catalogCountry(trip?: Pick<Trip, "destination_city" | "destination_iata"> | null): string | null {
  if (!trip) return null;
  const city = norm(withoutParens(String(trip.destination_city || "").split(",")[0]));
  const code = String(trip.destination_iata || "").trim().toUpperCase();
  const byCode = new Set<string>();
  for (const group of WORLD_DESTINATIONS_CATALOG) {
    for (const c of group.cities) {
      const country = countryOf(c.subtitle);
      if (!country) continue;
      if (city && norm(withoutParens(c.name)) === city) return country;
      if (code && c.code === code) byCode.add(country);
    }
  }
  return byCode.size === 1 ? Array.from(byCode)[0] : null;
}

/** true = destino no Brasil; false = exterior ou não reconhecido (mostra o câmbio). */
export function isDomesticTrip(trip?: Pick<Trip, "destination_city" | "destination_iata"> | null): boolean {
  return norm(catalogCountry(trip) || "") === "brasil";
}
