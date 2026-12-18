'use client';
// R6: destino da viagem (foto, fuso, coordenadas), fuso da origem e clima, para o topo do Meu Pacote.
// Viagem já ligada a destinations: lê a linha (o navegador só lê essa tabela).
// Viagem sem destino ligado (as antigas): pede ao servidor para achar/criar e ligar. Uma tentativa por visita.
import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { linkDestination } from '@/lib/destinations/client';
import type { WeatherResult } from '@/lib/weather';
import type { Destination, Trip } from '@/types';

const COLUMNS =
  'id,name,country,country_code,iata,latitude,longitude,timezone,currency,photo_url,photo_source,photo_credit,photo_page_url';
const ORIGIN_KEY = 'garimpatrip:originTz:';

export function useDestination(supabase: SupabaseClient | null, trip: Trip | null) {
  const [destination, setDestination] = useState<Destination | null>(null);
  const [originTz, setOriginTz] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherResult | null>(null);
  const [loading, setLoading] = useState(false);
  const tried = useRef<Set<string>>(new Set());

  const tripId = trip?.id ?? '';
  const destId = trip?.destination_id ?? null;
  const destLabel = trip?.destination_city ?? '';
  const destIata = trip?.destination_iata ?? null;
  const originLabel = trip?.origin_city ?? '';
  const originIata = trip?.origin_iata ?? null;

  // Destino
  useEffect(() => {
    let off = false;
    setDestination(null);
    setWeather(null);
    if (!supabase || !tripId || !destLabel) return;
    (async () => {
      setLoading(true);
      let row: Destination | null = null;
      if (destId) {
        const { data } = await supabase.from('destinations').select(COLUMNS).eq('id', destId).maybeSingle();
        row = (data as Destination) ?? null;
      }
      if (!row && !tried.current.has(tripId)) {
        tried.current.add(tripId);
        row = await linkDestination({ label: destLabel, tripId, iata: destIata });
      }
      if (!off) {
        setDestination(row);
        setLoading(false);
      }
    })();
    return () => {
      off = true;
    };
  }, [supabase, tripId, destId, destLabel, destIata]);

  // Fuso da origem (guardado na aba para não perguntar de novo)
  useEffect(() => {
    let off = false;
    setOriginTz(null);
    if (!originLabel) return;
    const key = ORIGIN_KEY + originLabel.toLowerCase();
    const cached = typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
    if (cached) {
      setOriginTz(cached);
      return;
    }
    linkDestination({ label: originLabel, iata: originIata }).then((d) => {
      if (off || !d?.timezone) return;
      setOriginTz(d.timezone);
      try {
        window.sessionStorage.setItem(key, d.timezone);
      } catch {}
    });
    return () => {
      off = true;
    };
  }, [originLabel, originIata]);

  // Clima
  const lat = destination?.latitude ?? null;
  const lon = destination?.longitude ?? null;
  const tz = destination?.timezone ?? '';
  const start = trip?.start_date ?? '';
  const end = trip?.end_date ?? '';
  useEffect(() => {
    let off = false;
    setWeather(null);
    if (lat == null || lon == null) return;
    const qs = new URLSearchParams({ lat: String(lat), lon: String(lon), tz });
    if (start) qs.set('start', start.slice(0, 10));
    if (end) qs.set('end', end.slice(0, 10));
    fetch(`/api/destinations/weather?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!off) setWeather((d?.weather as WeatherResult) ?? null);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [lat, lon, tz, start, end]);

  return { destination, originTz, weather, loading };
}
