// R6e: Resumo do Pacote
import { describe, expect, it } from 'vitest';
import { buildAreaSummaries, buildDayPlans, tripLength } from '@/lib/summary';
import type { PackageItem, Trip } from '@/types';

const trip = {
  id: 't1', user_id: 'u1', title: 'Férias', origin_city: 'São Paulo', origin_iata: 'GRU',
  destination_city: 'Salvador', destination_iata: 'SSA', start_date: '2027-01-10', end_date: '2027-01-14',
  is_flexible_dates: false, travelers_count: 2, budget_limit: 3000, status: 'planejando', created_at: '2026-12-01',
} as unknown as Trip;

const item = (p: Partial<PackageItem>): PackageItem => ({
  id: Math.random().toString(36).slice(2), trip_id: 't1', category_id: 3, title: 'x', status: 'planejado',
  estimated_cost: null, final_cost: null, currency: 'BRL', booking_reference: null, external_url: null, notes: null,
  created_at: '2026-12-01', ...p,
});

describe('R6e: resumo do pacote', () => {
  it('conta dias e noites', () => {
    expect(tripLength(trip)).toEqual({ days: 5, nights: 4 });
    expect(tripLength({ start_date: null, end_date: null })).toBeNull();
  });

  it('mostra as 11 áreas na ordem da tela', () => {
    const areas = buildAreaSummaries([], trip);
    expect(areas.map((a) => a.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(areas[0].id).toBe(8); // calendário é a área 1
  });

  it('usa o valor final quando existe e respeita o checkbox do orçamento', () => {
    const items = [
      item({ category_id: 3, title: 'Pelourinho', estimated_cost: 100, final_cost: 80, status: 'pago' }),
      item({ category_id: 3, title: 'Farol', estimated_cost: 50 }),
      item({ category_id: 3, title: 'Fora', estimated_cost: 999, in_budget: false }),
    ];
    const tours = buildAreaSummaries(items, trip).find((a) => a.id === 3)!;
    expect(tours.value).toContain('130');
    expect(tours.status).toBe('1 pago · 2 planejados');
    const budget = buildAreaSummaries(items, trip).find((a) => a.id === 9)!;
    expect(budget.value).toContain('130');
    expect(budget.lines[0]).toContain('80');
    expect(budget.lines.join(' ')).toContain('Por pessoa');
  });

  it('câmbio não soma e mostra lembretes', () => {
    const fx = buildAreaSummaries([item({ category_id: 7, title: 'Trocar dólar', estimated_cost: 500 })], trip).find((a) => a.id === 7)!;
    expect(fx.value).toBe('1 lembrete');
  });

  it('checklist mostra o que falta', () => {
    const items = [
      item({ category_id: 10, title: 'RG', status: 'pago', meta_details: { kind: 'documento', doc_key: 'rg' } }),
      item({ category_id: 10, title: 'CNH', meta_details: { kind: 'documento', doc_key: 'cnh' } }),
    ];
    const ck = buildAreaSummaries(items, trip).find((a) => a.id === 10)!;
    expect(ck.value).toBe('1 de 2');
    expect(ck.lines).toEqual(['Falta: CNH']);
  });

  it('monta o roteiro dia a dia com horários e cópias do calendário', () => {
    const items = [
      item({ category_id: 3, title: 'Pelourinho', cal_date: '2027-01-11', cal_time: '09:00:00',
        meta_details: { cal_copies: [{ cid: 'c1', date: '2027-01-12', order: 0, time: null, dur: null, note: '' }] } }),
      item({ category_id: 6, title: 'Moqueca', cal_date: '2027-01-11', cal_time: '13:00:00' }),
    ];
    const plan = buildDayPlans(items, trip);
    expect(plan).toHaveLength(5);
    expect(plan[1].items).toEqual([{ time: '09:00', title: 'Pelourinho' }, { time: '13:00', title: 'Moqueca' }]);
    expect(plan[2].items).toEqual([{ time: '', title: 'Pelourinho' }]);
    expect(plan[0].items).toEqual([]);
  });
});
