// R6: no navegador, liga uma viagem ao destino (tabela destinations).
// Usa as coordenadas do lugar clicado na lista, quando existem. Nunca trava a criação da viagem:
// se algo falhar, a viagem fica sem destino ligado e o Meu Pacote tenta de novo ao abrir.
import { coordsFor } from "@/lib/placeCoords";
import type { Destination } from "@/types";

export async function linkDestination(opts: {
  label: string;
  tripId?: string | null;
  iata?: string | null;
}): Promise<Destination | null> {
  try {
    const coords = coordsFor(opts.label);
    const res = await fetch("/api/destinations/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: opts.label,
        tripId: opts.tripId ?? null,
        iata: opts.iata ?? null,
        lat: coords?.lat ?? null,
        lon: coords?.lon ?? null,
      }),
    });
    if (!res.ok) {
      console.warn(`[GarimpaTrip] destino "${opts.label}": o servidor respondeu ${res.status}`);
      return null;
    }
    const data = await res.json();
    if (data?.reason) console.warn(`[GarimpaTrip] destino "${opts.label}": ${data.reason}`); // R6b: diagnóstico
    return (data?.destination as Destination) ?? null;
  } catch (err) {
    console.warn(`[GarimpaTrip] destino "${opts.label}":`, err);
    return null;
  }
}
