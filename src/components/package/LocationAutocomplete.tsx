"use client";
// Autocomplete de endereço (Photon / OpenStreetMap, gratuito, chamado direto do navegador).
// Etapa 2b: botão para limpar o endereço e estilos movidos para o globals.css
// (antes estavam no Package.module.css e a lista de sugestões ficava sem estilo).
import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { trackedFetch } from "@/lib/browserApi"; // R2a: registra a chamada no painel
import { PHOTON_API_URL } from "@/lib/thirdPartyUrls/externalUrls";

type Suggestion = { name: string; street?: string; housenumber?: string; city?: string; state?: string; country?: string; lat: number; lon: number; osm_id?: number; osm_type?: string };
export type PickedPlace = { address: string; latitude: number; longitude: number; place_id: string };
interface Props {
  value?: string | null;
  placeholder?: string;
  onSelect: (place: PickedPlace) => void;
  /** Se informado, aparece um X para apagar o endereço. */
  onClear?: () => void;
}

export function LocationAutocomplete({ value, placeholder = "Endereço opcional para aparecer no mapa", onSelect, onClear }: Props) {
  const [query, setQuery] = useState(value || "");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  // endereço escolhido na lista (evita buscar de novo o que acabou de ser escolhido)
  const [picked, setPicked] = useState(value || "");
  useEffect(() => { setQuery(value || ""); setPicked(value || ""); }, [value]);
  useEffect(() => {
    if (query.trim().length < 3 || query === picked) { setSuggestions([]); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const url = `${PHOTON_API_URL}?q=${encodeURIComponent(query)}&limit=5&lang=pt`;
        const response = await trackedFetch(url);
        const data = await response.json() as { features?: Array<{ properties: Suggestion; geometry: { coordinates: [number, number] } }> };
        if (!cancelled) setSuggestions((data.features || []).map((feature) => ({ ...feature.properties, lon: feature.geometry.coordinates[0], lat: feature.geometry.coordinates[1] })));
      } catch { if (!cancelled) setSuggestions([]); }
      finally { if (!cancelled) setLoading(false); }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, picked]);
  const label = (place: Suggestion) => [place.name, place.street, place.housenumber, place.city, place.state, place.country].filter(Boolean).join(", ");
  return (
    <div className="gt-location-autocomplete">
      <div className="gt-location-field">
        <input className="gt-input" value={query} placeholder={placeholder} onChange={(event) => setQuery(event.target.value)} aria-label={placeholder} />
        {onClear && value && (
          <button type="button" className="gt-location-clear" onClick={() => { setQuery(""); setPicked(""); setSuggestions([]); onClear(); }} aria-label="Apagar endereço" title="Apagar endereço">
            <X size={13} />
          </button>
        )}
      </div>
      {loading && <small>Buscando endereço…</small>}
      {!loading && query.trim().length >= 3 && query !== picked && suggestions.length === 0 && (
        <small>Escolha um endereço da lista para salvar.</small>
      )}
      {suggestions.length > 0 && (
        <ul className="gt-location-suggestions">
          {suggestions.map((place, index) => (
            <li key={`${place.osm_type || "p"}-${place.osm_id || index}`}>
              <button type="button" onClick={() => { const address = label(place); setQuery(address); setPicked(address); setSuggestions([]); onSelect({ address, latitude: place.lat, longitude: place.lon, place_id: `${place.osm_type || "photon"}:${place.osm_id || address}` }); }}>
                {label(place)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
