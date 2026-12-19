import 'server-only';
// R7b: trechos a pé já calculados, guardados em walking_segments (migração 011).
// Só o servidor lê e grava (service_role). Um trecho vale para todos os pacotes e
// é recalculado depois de WALK_CACHE_DAYS dias. Se o Supabase falhar, o site só não guarda.
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { WALK_CACHE_DAYS, type WalkLevel, type WalkResult } from '@/lib/walking';

interface Row {
  segment_key: string;
  distance_m: number;
  duration_min: number;
  ascent_m: number;
  descent_m: number;
  max_up_pct: number;
  max_down_pct: number;
  level: WalkLevel;
  calculated_at: string;
}

const toResult = (r: Row): WalkResult => ({
  key: r.segment_key,
  distanceM: r.distance_m,
  durationMin: r.duration_min,
  ascentM: r.ascent_m,
  descentM: r.descent_m,
  maxUpPct: r.max_up_pct,
  maxDownPct: r.max_down_pct,
  level: r.level,
});

/** Trechos guardados e ainda válidos, por chave. */
export async function readWalkingCache(keys: string[]): Promise<Map<string, WalkResult>> {
  const out = new Map<string, WalkResult>();
  const db = getSupabaseAdmin();
  if (!db || keys.length === 0) return out;
  const since = new Date(Date.now() - WALK_CACHE_DAYS * 86_400_000).toISOString();
  try {
    const { data, error } = await db
      .from('walking_segments')
      .select('segment_key, distance_m, duration_min, ascent_m, descent_m, max_up_pct, max_down_pct, level, calculated_at')
      .in('segment_key', keys)
      .gte('calculated_at', since);
    if (error) {
      console.warn('[walking_segments] leitura:', error.message);
      return out;
    }
    (data as Row[] | null)?.forEach((r) => out.set(r.segment_key, toResult(r)));
  } catch (err) {
    console.warn('[walking_segments] leitura:', err);
  }
  return out;
}

/** Guarda (ou atualiza) os trechos calculados agora. */
export async function saveWalkingCache(results: WalkResult[]): Promise<void> {
  const db = getSupabaseAdmin();
  if (!db || results.length === 0) return;
  const now = new Date().toISOString();
  try {
    const { error } = await db.from('walking_segments').upsert(
      results.map((r) => ({
        segment_key: r.key,
        distance_m: r.distanceM,
        duration_min: r.durationMin,
        ascent_m: r.ascentM,
        descent_m: r.descentM,
        max_up_pct: r.maxUpPct,
        max_down_pct: r.maxDownPct,
        level: r.level,
        calculated_at: now,
      })),
      { onConflict: 'segment_key' },
    );
    if (error) console.warn('[walking_segments] gravação:', error.message);
  } catch (err) {
    console.warn('[walking_segments] gravação:', err);
  }
}
