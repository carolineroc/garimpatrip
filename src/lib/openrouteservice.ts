import 'server-only';
// Caminhada a pé com relevo (OpenRouteService / HeiGIT, plano Standard gratuito, uso comercial permitido).
// R7b: devolve subidas, descidas e o trecho mais íngreme de um trecho entre duas paradas.
// A cota (2.000/dia e 40/min, bloqueio em 90%) é controlada em src/lib/apiGate.ts.
import { apiFetch, QuotaBlockedError } from '@/lib/apiGate';
import { OPENROUTESERVICE_WALKING_URL } from '@/lib/thirdPartyUrls/externalUrls';
import { buildWalkResult, segmentKey, type WalkPoint, type WalkResult } from '@/lib/walking';

export class WalkingNotConfiguredError extends Error {
  constructor() {
    super('OPENROUTESERVICE_API_KEY não configurada');
    this.name = 'WalkingNotConfiguredError';
  }
}

/** Calcula um trecho. Devolve null se a OpenRouteService não achar caminho a pé. */
export async function calculateWalkingSegment(from: WalkPoint, to: WalkPoint): Promise<WalkResult | null> {
  const apiKey = process.env.OPENROUTESERVICE_API_KEY;
  if (!apiKey) throw new WalkingNotConfiguredError();

  try {
    const res = await apiFetch(OPENROUTESERVICE_WALKING_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: apiKey.trim(),
        Accept: 'application/json, application/geo+json',
      },
      body: JSON.stringify({
        coordinates: [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
        elevation: true,
        instructions: false,
      }),
      cache: 'no-store', // o trecho fica guardado em walking_segments
    });

    if (!res.ok) {
      console.error('[OpenRouteService] Erro HTTP:', res.status, await res.text().catch(() => ''));
      return null;
    }

    const data = await res.json();
    const feature = data.features?.[0];
    if (!feature) return null;
    const props = feature.properties || {};
    const coords: [number, number, number][] = feature.geometry?.coordinates || [];
    return buildWalkResult(segmentKey(from, to), props.summary || {}, props.ascent, props.descent, coords);
  } catch (err) {
    if (err instanceof QuotaBlockedError) throw err; // a rota mostra o aviso de cota
    console.error('[OpenRouteService] Falha na requisição:', err);
    return null;
  }
}
