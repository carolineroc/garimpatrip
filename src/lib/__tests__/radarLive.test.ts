import { describe, expect, it } from 'vitest';
import {
  aviasalesLink, buildCheapDeals, buildMonthPrices, cheapestMonth, dailyTrend, monthLabel, summarizeFx,
  type PlaceInfo,
} from '@/lib/radar';

const places = new Map<string, PlaceInfo>([
  ['REC', { name: 'Recife', countryCode: 'BR', countryName: 'Brasil' }],
  ['SSA', { name: 'Salvador', countryCode: 'BR', countryName: 'Brasil' }],
  ['LIS', { name: 'Lisboa', countryCode: 'PT', countryName: 'Portugal' }],
]);

describe('R7: destinos mais baratos saindo da cidade', () => {
  const data = [
    { destination: 'LIS', price: 3100, departure_at: '2027-03-02T10:00:00Z', return_at: '2027-03-12T10:00:00Z', airline: 'TP', transfers: 0, link: '/search/REC0203LIS12031?t=x' },
    { destination: 'SSA', price: 520, departure_at: '2027-02-10T08:00:00Z', airline: 'G3', transfers: 0 },
    { destination: 'SSA', price: 610, departure_at: '2027-02-11T08:00:00Z' },
    { destination: 'REC', price: 10 },
    { destination: 'XYZ', price: 900, return_at: '2027-04-01' },
    { destination: 'B1', price: 1 },
    { destination: 'FOR', price: 0 },
  ];
  const deals = buildCheapDeals(data, places, 'REC', '596330');

  it('um por destino, do mais barato, sem a própria origem nem preço zerado', () => {
    expect(deals.map((d) => d.destination)).toEqual(['SSA', 'XYZ', 'LIS']);
    expect(deals[0].price).toBe(520);
  });
  it('nome em português, país e nacional/internacional', () => {
    expect(deals[0]).toMatchObject({ city: 'Salvador', domestic: true, roundTrip: false });
    expect(deals[2]).toMatchObject({ city: 'Lisboa', country: 'Portugal', domestic: false, roundTrip: true });
    expect(deals[1].city).toBe('XYZ');
  });
  it('link de compra sempre com o marcador de afiliada', () => {
    expect(deals[2].url).toBe('https://www.aviasales.com/search/REC0203LIS12031?t=x&marker=596330');
    expect(deals[0].url).toBe('https://www.aviasales.com/search/REC1002SSA1?marker=596330');
  });
  it('respeita o limite', () => {
    expect(buildCheapDeals(data, places, 'REC', 'm', 1)).toHaveLength(1);
  });
});

describe('R7: mês mais barato', () => {
  const now = new Date('2027-01-15T12:00:00Z');
  const data = {
    '2026-12': { price: 100, departure_at: '2026-12-20T00:00:00Z' },
    '2027-03': { price: 700, departure_at: '2027-03-05T00:00:00Z', return_at: '2027-03-15T00:00:00Z' },
    '2027-01': { price: 900, departure_at: '2027-01-28T00:00:00Z' },
    '2027-02': { price: 650.4, departure_at: '2027-02-02T00:00:00Z', link: '/search/GRU0202SSA1' },
  };
  const list = buildMonthPrices(data, 'GRU', 'SSA', 'm', now);
  it('só do mês atual em diante, em ordem', () => {
    expect(list.map((m) => m.month)).toEqual(['2027-01', '2027-02', '2027-03']);
  });
  it('aponta o mais barato', () => {
    expect(cheapestMonth(list)?.month).toBe('2027-02');
    expect(cheapestMonth(list)?.price).toBe(650);
    expect(cheapestMonth([])).toBeNull();
  });
  it('vazio quando a API não devolve nada', () => {
    expect(buildMonthPrices(null, 'GRU', 'SSA', 'm')).toEqual([]);
  });
  it('nome do mês', () => {
    expect(monthLabel('2027-02')).toBe('fev/2027');
  });
});

describe('R7: tendência e câmbio', () => {
  it('menor preço de cada dia de coleta', () => {
    const now = new Date('2027-01-31T12:00:00Z');
    const recs = [
      { flight_date: '2027-02-01', price: 500, airline: null, stops: 0, recorded_at: '2027-01-30T06:00:00Z' },
      { flight_date: '2027-02-02', price: 450, airline: null, stops: 0, recorded_at: '2027-01-30T06:00:00Z' },
      { flight_date: '2027-02-02', price: 480, airline: null, stops: 0, recorded_at: '2027-01-31T06:00:00Z' },
      { flight_date: '2027-02-02', price: 300, airline: null, stops: 0, recorded_at: '2026-11-01T06:00:00Z' },
    ];
    expect(dailyTrend(recs, 30, now)).toEqual([{ day: '2027-01-30', price: 450 }, { day: '2027-01-31', price: 480 }]);
  });
  it('variação do dólar no período', () => {
    const rows = [
      { currency_pair: 'USD_BRL', rate: 5, recorded_at: '2027-01-01T06:00:00Z' },
      { currency_pair: 'USD_BRL', rate: '5.2', recorded_at: '2027-01-10T06:00:00Z' },
      { currency_pair: 'EUR_BRL', rate: 6, recorded_at: '2027-01-10T06:00:00Z' },
    ];
    const fx = summarizeFx(rows, 'USD_BRL', 5.5)!;
    expect(fx.now).toBe(5.5);
    expect(fx.changePct).toBe(10);
    expect(fx.points).toHaveLength(2);
    expect(summarizeFx(rows, 'EUR_BRL')?.changePct).toBeNull();
    expect(summarizeFx([], 'USD_BRL')).toBeNull();
  });
});
