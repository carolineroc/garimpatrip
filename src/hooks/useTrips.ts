'use client';
// Lista as viagens do usuário logado e lembra qual está selecionada (no navegador).
// R6: se a sessão venceu ("JWT expired"), renova e tenta de novo. Ao voltar para a aba, recarrega.
// R6d: também carrega os pacotes de exemplo (para quem está logado ou não).
//   trips   = só as viagens da pessoa (as que contam no limite)
//   samples = exemplos de outras contas (só leitura)
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { withFreshSession } from '@/lib/supabase/session';
import { pickSamples } from '@/lib/samples';
import type { Trip } from '@/types';

const STORAGE_KEY = 'garimpatrip:selectedTrip';
const SEED_KEY = 'garimpatrip:sampleSeed';

function sessionSeed(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const saved = window.sessionStorage.getItem(SEED_KEY);
    if (saved) return Number(saved) || 0;
    const seed = Math.random();
    window.sessionStorage.setItem(SEED_KEY, String(seed));
    return seed;
  } catch {
    return 0;
  }
}

export function useTrips(
  supabase: SupabaseClient | null,
  user: User | null,
  initialTripId?: string,
  opts: { preferSample?: boolean; includeSamples?: boolean } = {},
) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [samples, setSamples] = useState<Trip[]>([]);
  const [selectedId, setSelectedIdState] = useState<string>('');
  const [loading, setLoading] = useState(Boolean(supabase)); // R6d: evita piscar o aviso de login antes dos exemplos
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id ?? null;
  const preferSample = Boolean(opts.preferSample);
  const includeSamples = Boolean(opts.includeSamples); // Descobrir só usa as viagens da pessoa

  const reload = useCallback(async () => {
    if (!supabase) {
      setTrips([]);
      setSamples([]);
      return;
    }
    setLoading(true);
    const [own, ex] = await Promise.all([
      userId
        ? withFreshSession(supabase, () =>
            supabase.from('trips').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          )
        : Promise.resolve({ data: [] as Trip[], error: null }),
      includeSamples
        ? supabase.from('trips').select('*').eq('is_sample', true).order('created_at', { ascending: true })
        : Promise.resolve({ data: [] as Trip[], error: null }),
    ]);
    setLoading(false);
    if (own.error) {
      setError(own.error.message); // a lista que já estava na tela continua lá
      return;
    }
    setError(null);
    const list = (own.data ?? []) as Trip[];
    // exemplo ainda não publicado (migração 010 não rodou) -> ex.error; segue sem exemplos
    const shown = ex.error ? [] : pickSamples(((ex.data ?? []) as Trip[]).filter((t) => t.user_id !== userId), sessionSeed());
    setTrips(list);
    setSamples(shown);
    const all = [...list, ...shown];
    setSelectedIdState((current) => {
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
      // R6d1: botão da página inicial abre o exemplo que já estava aberto (ou o primeiro)
      const firstSample = preferSample ? (shown.find((t) => t.id === current) ?? shown.find((t) => t.id === stored) ?? shown[0])?.id : undefined;
      const wanted = [initialTripId, firstSample, current, stored].find((id) => id && all.some((t) => t.id === id));
      return wanted ?? list.find((t) => t.status !== 'arquivado')?.id ?? list[0]?.id ?? shown[0]?.id ?? '';
    });
  }, [supabase, userId, initialTripId, preferSample, includeSamples]);

  useEffect(() => {
    reload();
  }, [reload]);

  // R6: computador dormiu ou a aba ficou parada: ao voltar, confere a sessão e recarrega
  useEffect(() => {
    if (!supabase || !userId) return;
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - last < 5 * 60 * 1000) return; // só depois de 5 min fora
      last = Date.now();
      reload();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') last = Date.now();
    };
    document.addEventListener('visibilitychange', onHidden);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [supabase, userId, reload]);

  const setSelectedId = useCallback((id: string) => {
    setSelectedIdState(id);
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const selectedTrip = trips.find((t) => t.id === selectedId) ?? samples.find((t) => t.id === selectedId) ?? null;
  /** R6d: o pacote aberto é um exemplo de outra conta (só leitura) */
  const isSampleView = Boolean(selectedTrip && selectedTrip.user_id !== userId);

  return { trips, samples, selectedTrip, selectedId, setSelectedId, reload, loading, error, isSampleView };
}
