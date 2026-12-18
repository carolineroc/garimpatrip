// GET /api/discover/search?origin=...&destination=...&month=AAAA-MM
import { NextResponse, after } from 'next/server';
import { currentUserId, recordEvent } from '@/lib/events/server'; // R5
import {
  searchFlights,
  searchHotels,
  searchTours,
  searchFood, // Etapa 2c
  searchTransport,
  searchWeb,
} from '@/lib/providers';
import type { SearchResponse, SearchResult } from '@/types';
import { parsePoint, withDestinationPoint } from '@/lib/destinationPoint';

function clean(value: string | null, max = 80): string {
  return (value ?? '').replace(/[<>]/g, '').trim().slice(0, max);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const destination = clean(searchParams.get('destination'));
  const origin = clean(searchParams.get('origin')) || 'São Paulo';
  const month = clean(searchParams.get('month'), 7);

  if (destination.length < 2) {
    return NextResponse.json({ error: 'Informe o destino para pesquisar.' }, { status: 400 });
  }

  // Executa todas as buscas em paralelo para máxima velocidade
  // R2e: coordenadas do lugar escolhido na lista (se vieram)
  const point = parsePoint(searchParams.get('lat'), searchParams.get('lon'), destination);
  const [flightsRes, hotelsRes, toursRes, transportRes, webRes, foodRes] = await withDestinationPoint(point, () => Promise.allSettled([
    searchFlights(origin, destination, month || undefined),
    searchHotels(destination),
    searchTours(destination),
    searchTransport(destination, origin),
    searchWeb(destination),
    searchFood(destination),
  ]));

  const flights: SearchResponse = flightsRes.status === 'fulfilled' ? flightsRes.value : { results: [] };
  const hotels: SearchResponse = hotelsRes.status === 'fulfilled' ? hotelsRes.value : { results: [] };
  const tours: SearchResponse = toursRes.status === 'fulfilled' ? toursRes.value : { results: [] };
  const transport: SearchResponse = transportRes.status === 'fulfilled' ? transportRes.value : { results: [] };
  const web: SearchResponse = webRes.status === 'fulfilled' ? webRes.value : { results: [] };
  const food: SearchResponse = foodRes.status === 'fulfilled' ? foodRes.value : { results: [] };

  // Combina todos os resultados mantendo lista única para compatibilidade
  const allResults: SearchResult[] = [
    ...(flights.results || []),
    ...(hotels.results || []),
    ...(tours.results || []),
    ...(food.results || []),
    ...(transport.results || []),
    ...(web.results || []),
  ];

  // R5: grava a busca depois de responder (não atrasa a tela)
  after(async () => {
    await recordEvent(request, {
      event_type: 'search',
      page_path: '/discover',
      destination,
      origin,
      search_term: destination,
      found_results: allResults.length > 0,
      user_id: await currentUserId(),
      metadata: {
        month: month || null,
        picked_from_list: Boolean(point),
        results: {
          voos: flights.results?.length || 0,
          hoteis: hotels.results?.length || 0,
          passeios: tours.results?.length || 0,
          comida: food.results?.length || 0,
          transporte: transport.results?.length || 0,
          web: web.results?.length || 0,
        },
      },
    });
  });

  return NextResponse.json({
    origin,
    destination,
    month: month || null,
    flights,
    hotels,
    tours,
    food,
    transport,
    web,
    results: allResults,
  });
}
