// R7b: subidas e descidas a pé entre as paradas do mapa do dia.
// POST { segments: [{ from: {lat, lon}, to: {lat, lon} }], cacheOnly?: boolean }
// - Primeiro procura em walking_segments (não gasta cota).
// - O que falta é calculado na OpenRouteService e guardado, a não ser que cacheOnly seja true
//   (o Resumo dos Pacotes só mostra o que já foi calculado).
// - Até 12 trechos por pedido, cada um com até 5 km em linha reta.
import { NextResponse } from 'next/server';
import { QuotaBlockedError } from '@/lib/apiGate';
import { calculateWalkingSegment, WalkingNotConfiguredError } from '@/lib/openrouteservice';
import { readWalkingCache, saveWalkingCache } from '@/lib/walkingCache';
import {
  MAX_SEGMENTS_PER_REQUEST, MAX_WALK_KM, okPoint, segmentKey, straightKm,
  type WalkPoint, type WalkResult,
} from '@/lib/walking';

type Status = 'ok' | 'partial' | 'quota' | 'not_configured' | 'error';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
  }
  const raw = (body as { segments?: unknown })?.segments;
  const cacheOnly = (body as { cacheOnly?: unknown })?.cacheOnly === true;
  if (!Array.isArray(raw) || raw.length === 0) {
    return NextResponse.json({ error: 'Informe os trechos.' }, { status: 400 });
  }

  // Trechos válidos, sem repetir e dentro do limite de distância
  const wanted = new Map<string, { from: WalkPoint; to: WalkPoint }>();
  for (const s of raw.slice(0, MAX_SEGMENTS_PER_REQUEST)) {
    const from = (s as { from?: unknown })?.from;
    const to = (s as { to?: unknown })?.to;
    if (!okPoint(from) || !okPoint(to)) continue;
    if (straightKm(from, to) > MAX_WALK_KM) continue;
    wanted.set(segmentKey(from, to), { from, to });
  }
  if (wanted.size === 0) return NextResponse.json({ results: [], status: 'ok' satisfies Status });

  const cached = await readWalkingCache([...wanted.keys()]);
  const results: WalkResult[] = [...cached.values()];
  const missing = [...wanted.entries()].filter(([k]) => !cached.has(k));
  if (cacheOnly || missing.length === 0) {
    return NextResponse.json({ results, status: 'ok' satisfies Status });
  }

  let status: Status = 'ok';
  const fresh: WalkResult[] = [];
  for (const [, seg] of missing) {
    try {
      const r = await calculateWalkingSegment(seg.from, seg.to);
      if (r) fresh.push(r);
      else status = 'partial';
    } catch (err) {
      if (err instanceof QuotaBlockedError) {
        status = 'quota';
        break;
      }
      if (err instanceof WalkingNotConfiguredError) {
        status = 'not_configured';
        break;
      }
      status = 'error';
      break;
    }
  }
  await saveWalkingCache(fresh);
  if (status === 'error' && fresh.length > 0) status = 'partial';
  return NextResponse.json({ results: [...results, ...fresh], status });
}
