// Perfil de caminhada (OpenRouteService). A cota é controlada em src/lib/apiGate.ts (R2a).
import { NextResponse } from 'next/server';
import { calculateWalkingElevation } from '@/lib/openrouteservice';
import { QuotaBlockedError } from '@/lib/apiGate';
import { OSM_DIRECTIONS_URL } from '@/lib/thirdPartyUrls/externalUrls';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const startLon = parseFloat(searchParams.get('startLon') || '');
  const startLat = parseFloat(searchParams.get('startLat') || '');
  const endLon = parseFloat(searchParams.get('endLon') || '');
  const endLat = parseFloat(searchParams.get('endLat') || '');

  if (isNaN(startLon) || isNaN(startLat) || isNaN(endLon) || isNaN(endLat)) {
    return NextResponse.json(
      { error: 'Coordenadas invalidas. Informe startLon, startLat, endLon e endLat.' },
      { status: 400 }
    );
  }

  const fallbackUrl =
    `${OSM_DIRECTIONS_URL}?engine=fossgis_osrm_foot&route=` +
    startLat + '%2C' + startLon + '%3B' + endLat + '%2C' + endLon;

  try {
    const route = await calculateWalkingElevation(startLon, startLat, endLon, endLat);
    if (!route) {
      return NextResponse.json({
        fallback: true,
        message: 'Nao foi possivel calcular o perfil exato no momento. Visualize diretamente no mapa:',
        fallbackUrl,
      });
    }
    return NextResponse.json({ route, fallbackUrl });
  } catch (err) {
    if (err instanceof QuotaBlockedError) {
      return NextResponse.json({
        fallback: true,
        quotaExceeded: true,
        message: 'Limite diario de consultas do mapa atingido. Voce pode visualizar o trajeto no OpenStreetMap:',
        fallbackUrl,
      });
    }
    return NextResponse.json({
      fallback: true,
      message: 'Nao foi possivel calcular o perfil exato no momento. Visualize diretamente no mapa:',
      fallbackUrl,
    });
  }
}
