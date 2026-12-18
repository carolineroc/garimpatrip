// R6: clima, fusos, destinos e sessão vencida.
import { describe, expect, it } from 'vitest';
import { addDays, climateMonths, summarizeForecast, weatherEmoji, weatherPlan } from '@/lib/weather';
import { differenceSentence, tzOffsetMinutes, utcLabel } from '@/lib/timezones';
import { countryFromLabel, countryNamePt, distanceKm, placeNameFromLabel, stripHtml } from '@/lib/destinations/shared';
import { isExpiredSessionError, withFreshSession } from '@/lib/supabase/session';

describe('clima: qual fonte usar', () => {
  const today = '2027-01-10';
  it('viagem nos próximos 9 dias -> previsão', () => {
    const p = weatherPlan('2027-01-12', '2027-01-20', today);
    expect(p.mode).toBe('forecast');
    if (p.mode === 'forecast') expect(p.days).toEqual(['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18']);
  });
  it('viagem em andamento -> previsão a partir de hoje', () => {
    const p = weatherPlan('2027-01-05', '2027-01-11', today);
    expect(p).toEqual({ mode: 'forecast', days: ['2027-01-10', '2027-01-11'] });
  });
  it('viagem longe -> média dos meses (no máximo 3)', () => {
    expect(weatherPlan('2027-03-25', '2027-04-05', today)).toEqual({ mode: 'climate', months: [3, 4] });
    expect(weatherPlan('2027-06-01', '2027-10-01', today)).toEqual({ mode: 'climate', months: [6, 7, 8] });
  });
  it('viagem que já passou -> média', () => {
    expect(weatherPlan('2026-07-01', '2026-07-05', today)).toEqual({ mode: 'climate', months: [7] });
  });
  it('sem datas -> previsão dos próximos 5 dias', () => {
    const p = weatherPlan(null, null, today);
    expect(p.mode === 'forecast' && p.days.length).toBe(5);
  });
  it('addDays atravessa o mês', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
  });
});

describe('clima: resumo da MET Norway por dia local', () => {
  it('agrupa no horário de Bali (UTC+8) e pega o símbolo perto do meio-dia', () => {
    const ts = [
      { time: '2027-01-09T20:00:00Z', data: { instant: { details: { air_temperature: 26 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 1.5 } } } }, // 04h local do dia 10
      { time: '2027-01-10T04:00:00Z', data: { instant: { details: { air_temperature: 31.4 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' }, details: { precipitation_amount: 0 } }, next_6_hours: { summary: { symbol_code: 'partlycloudy_day' } } } }, // 12h local
      { time: '2027-01-10T15:00:00Z', data: { instant: { details: { air_temperature: 24.6 } }, next_1_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 0.5 } } } }, // 23h local
      { time: '2027-01-10T17:00:00Z', data: { instant: { details: { air_temperature: 20 } } } }, // 01h do dia 11: fora
    ];
    const days = summarizeForecast(ts, 'Asia/Makassar', ['2027-01-10']);
    expect(days).toEqual([{ date: '2027-01-10', tmax: 31, tmin: 25, rain: 2, symbol: 'partlycloudy' }]);
  });
  it('ícones', () => {
    expect(weatherEmoji('clearsky')).toBe('☀️');
    expect(weatherEmoji('heavyrainandthunder')).toBe('⛈️');
    expect(weatherEmoji('lightrainshowers')).toBe('🌦️');
  });
});

describe('clima: média da NASA POWER', () => {
  it('lê os meses e ignora -999', () => {
    const parameter = {
      T2M_MAX_AVG: { JAN: 30.09, MAR: -999 },
      T2M_MIN_AVG: { JAN: 22.89, MAR: 22.1 },
      PRECTOTCORR: { JAN: 10.21, MAR: 7.04 },
    };
    expect(climateMonths(parameter, [1, 3])).toEqual([
      { month: 1, tmax: 30, tmin: 23, rainPerDay: 10.2 },
      { month: 3, tmax: null, tmin: 22, rainPerDay: 7 },
    ]);
  });
});

describe('fusos', () => {
  const jan = new Date('2027-01-15T12:00:00Z');
  it('diferença São Paulo x Bali', () => {
    const sp = tzOffsetMinutes('America/Sao_Paulo', jan)!;
    const bali = tzOffsetMinutes('Asia/Makassar', jan)!;
    expect(sp).toBe(-180);
    expect(bali).toBe(480);
    expect(utcLabel(sp)).toBe('UTC−3');
    expect(differenceSentence('Bali', 'São Paulo', bali, sp)).toBe('Bali está 11 h à frente de São Paulo.');
  });
  it('meia hora e horário de verão', () => {
    expect(utcLabel(tzOffsetMinutes('Asia/Kolkata', jan)!)).toBe('UTC+5:30');
    expect(tzOffsetMinutes('Europe/Lisbon', new Date('2027-07-15T12:00:00Z'))).toBe(60);
    expect(differenceSentence('Lisboa', 'São Paulo', 60, -180)).toBe('Lisboa está 4 h à frente de São Paulo.');
    expect(differenceSentence('Santiago', 'São Paulo', -240, -180)).toBe('Santiago está 1 h atrás de São Paulo.');
  });
  it('fuso inválido não quebra', () => {
    expect(tzOffsetMinutes('Lugar/Inexistente', jan)).toBeNull();
  });
});

describe('destinos', () => {
  it('nome e país a partir do texto da lista', () => {
    expect(placeNameFromLabel('Ilha Grande, Rio de Janeiro, Brasil')).toBe('Ilha Grande');
    expect(placeNameFromLabel('Orlando (MCO)')).toBe('Orlando');
    expect(countryFromLabel('Bali, Indonésia')).toBe('Indonésia');
    expect(countryFromLabel('Bali')).toBeNull();
  });
  it('nome do país em português', () => {
    expect(countryNamePt('ID')).toBe('Indonésia');
    expect(countryNamePt('br')).toBe('Brasil');
  });
  it('Ilha Grande RJ e Ilha Grande PI são lugares diferentes', () => {
    expect(distanceKm(-23.15, -44.23, -2.86, -41.82)).toBeGreaterThan(2000);
    expect(distanceKm(-8.65, 115.22, -8.37, 115.15)).toBeLessThan(60);
  });
  it('tira o HTML do autor da foto', () => {
    expect(stripHtml('<a href="//commons.wikimedia.org/wiki/User:X">Fulano &amp; Cia</a>')).toBe('Fulano & Cia');
  });
});

describe('sessão vencida', () => {
  it('reconhece o erro', () => {
    expect(isExpiredSessionError({ message: 'JWT expired', code: 'PGRST303' })).toBe(true);
    expect(isExpiredSessionError({ message: 'duplicate key', code: '23505' })).toBe(false);
    expect(isExpiredSessionError(null)).toBe(false);
  });
  it('renova a sessão e tenta de novo uma vez', async () => {
    let calls = 0;
    let refreshed = 0;
    const fake = { auth: { refreshSession: async () => { refreshed++; return { error: null }; } } } as never;
    const r = await withFreshSession(fake, async () => {
      calls++;
      return calls === 1 ? { error: { message: 'JWT expired' }, data: null } : { error: null, data: [1] };
    });
    expect(calls).toBe(2);
    expect(refreshed).toBe(1);
    expect(r.data).toEqual([1]);
  });
  it('não tenta de novo em outros erros', async () => {
    let calls = 0;
    const fake = { auth: { refreshSession: async () => ({ error: null }) } } as never;
    await withFreshSession(fake, async () => {
      calls++;
      return { error: { message: 'outro erro' } };
    });
    expect(calls).toBe(1);
  });
});
