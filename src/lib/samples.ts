// R6d: pacotes de exemplo. A administradora publica pacotes reais como exemplo;
// quem visita vê até dois (um nacional e um internacional), só para olhar.
// "Adicionar aos meus roteiros" copia o exemplo para a conta da pessoa (aí conta no limite de 5).
import { isDomesticTrip } from "@/lib/tripScope";
import type { PackageItem, Trip } from "@/types";

/** Escolhe até dois exemplos: um nacional e um internacional. `seed` (0..1) sorteia quando há mais. */
export function pickSamples(list: Trip[], seed = 0): Trip[] {
  const samples = list.filter((t) => t.is_sample);
  const pick = (group: Trip[]) => (group.length ? group[Math.floor(seed * group.length) % group.length] : null);
  const domestic = pick(samples.filter((t) => isDomesticTrip(t)));
  const abroad = pick(samples.filter((t) => !isDomesticTrip(t)));
  const chosen = [domestic, abroad].filter(Boolean) as Trip[];
  if (chosen.length < 2) {
    // só há exemplos de um tipo: completa com outro do mesmo tipo
    const extra = samples.find((t) => !chosen.includes(t));
    if (extra) chosen.push(extra);
  }
  return chosen.slice(0, 2);
}

/** Viagem nova (da pessoa) a partir de um exemplo. */
export function sampleTripCopy(sample: Trip, userId: string): Record<string, unknown> {
  return {
    user_id: userId,
    title: `${sample.title}`.replace(/\s*\(exemplo\)\s*$/i, "").slice(0, 140) + " (cópia)",
    origin_city: sample.origin_city,
    origin_iata: sample.origin_iata,
    destination_city: sample.destination_city,
    destination_iata: sample.destination_iata,
    destination_id: sample.destination_id ?? null,
    start_date: sample.start_date,
    end_date: sample.end_date,
    is_flexible_dates: sample.is_flexible_dates,
    travelers_count: sample.travelers_count,
    budget_limit: sample.budget_limit,
    status: "planejamento",
  };
}

const NOT_COPIED = new Set(["id", "trip_id", "created_at", "updated_at"]);

/** Itens do exemplo prontos para gravar na viagem nova (sem id, com o trip_id novo). */
export function sampleItemsCopy(items: PackageItem[], newTripId: string): Record<string, unknown>[] {
  return items.map((it) => {
    const row: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(it)) if (!NOT_COPIED.has(k)) row[k] = v;
    row.trip_id = newTripId;
    // a pessoa ainda não comprou nada: tudo volta a "planejado"
    row.status = "planejado";
    row.final_cost = null;
    row.booking_reference = null;
    return row;
  });
}

/** "Preço encontrado em 10/10/2026 às 14h50" (hora de Brasília). null sem data válida. */
export function priceFoundLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `Preço encontrado em ${get("day")}/${get("month")}/${get("year")} às ${get("hour")}h${get("minute")}`;
}
