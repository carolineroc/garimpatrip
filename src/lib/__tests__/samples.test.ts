// R6d: pacotes de exemplo
import { describe, expect, it } from 'vitest';
import { pickSamples, priceFoundLabel, sampleItemsCopy, sampleTripCopy } from '@/lib/samples';
import type { PackageItem, Trip } from '@/types';

const trip = (id: string, city: string, iata: string, extra: Partial<Trip> = {}): Trip => ({
  id, user_id: 'admin', title: `Exemplo ${city}`, origin_city: 'São Paulo', origin_iata: 'GRU',
  destination_city: city, destination_iata: iata, start_date: '2027-01-02', end_date: '2027-01-06',
  is_flexible_dates: false, travelers_count: 2, budget_limit: 5000, status: 'planejamento',
  created_at: '2026-12-01', is_sample: true, ...extra,
});

describe('pickSamples', () => {
  const ssa = trip('1', 'Salvador', 'SSA');
  const rec = trip('2', 'Recife', 'REC');
  const bue = trip('3', 'Buenos Aires', 'EZE');
  it('mostra um nacional e um internacional', () => {
    const got = pickSamples([ssa, rec, bue], 0);
    expect(got).toHaveLength(2);
    expect(got.map((t) => t.id)).toContain('3');
  });
  it('sorteia entre os nacionais', () => {
    expect(pickSamples([ssa, rec, bue], 0.9).map((t) => t.id)).toEqual(['2', '3']);
  });
  it('ignora pacotes que não são exemplo e completa com o mesmo tipo', () => {
    expect(pickSamples([ssa, rec, trip('4', 'Lisboa', 'LIS', { is_sample: false })], 0).map((t) => t.id)).toEqual(['1', '2']);
  });
});

describe('cópia do exemplo', () => {
  it('a viagem vai para a pessoa, como cópia', () => {
    const row = sampleTripCopy(trip('1', 'Salvador', 'SSA'), 'user-9');
    expect(row.user_id).toBe('user-9');
    expect(row.title).toBe('Exemplo Salvador (cópia)');
    expect(row).not.toHaveProperty('is_sample');
    expect(row).not.toHaveProperty('id');
  });
  it('os itens perdem id, status pago e valor final', () => {
    const item = { id: 'x', trip_id: '1', category_id: 3, title: 'Pelourinho', status: 'pago', estimated_cost: 50,
      final_cost: 40, currency: 'BRL', booking_reference: 'ABC', external_url: null, notes: null, created_at: 'x',
      cal_date: '2027-01-03' } as PackageItem;
    const [row] = sampleItemsCopy([item], 'novo');
    expect(row).toMatchObject({ trip_id: 'novo', status: 'planejado', final_cost: null, booking_reference: null, cal_date: '2027-01-03' });
    expect(row).not.toHaveProperty('id');
    expect(row).not.toHaveProperty('created_at');
  });
});

describe('priceFoundLabel', () => {
  it('mostra data e hora de Brasília', () => {
    expect(priceFoundLabel('2026-10-10T17:50:00Z')).toBe('Preço encontrado em 10/10/2026 às 14h50');
  });
  it('sem data, nada', () => {
    expect(priceFoundLabel(null)).toBeNull();
    expect(priceFoundLabel('xx')).toBeNull();
  });
});
