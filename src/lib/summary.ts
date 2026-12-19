// R6e: Resumo do Pacote. Funções puras que montam o resumo (só leitura) do pacote aberto:
// os números de cada uma das 11 áreas e o roteiro dia a dia.
import type { PackageItem, Trip } from '@/types';
import { PACKAGE_AREAS, BUDGET_CATEGORY_IDS, areaNumber } from '@/lib/categories';
import { summarizeBudget, inBudget, itemCost } from '@/lib/budget';
import { anchorsForDay, calendarDays, dayLabel, sortDayItems, timeLabel } from '@/lib/calendar';
import { withCalendarCopies } from '@/lib/calendarCopies';
import { isDocItem, isDocHidden, isPacked } from '@/lib/documents';
import { formatBRL } from '@/lib/format';

export interface AreaSummary {
  id: number; // category_id gravado no banco
  number: number; // número que aparece na tela (1 a 11)
  title: string;
  value: string; // valor do canto do card (R$, "5 dias", "3 de 4")
  lines: string[]; // até 3 itens da área
  more: number; // quantos itens não couberam
  status: string | null; // "2 pagos · 1 reservado"
  empty: boolean;
}

export interface DayPlan {
  date: string;
  label: string; // "Sáb 13/02"
  anchors: string[]; // chegada, partida, check-in, check-out
  items: { time: string; title: string }[];
}

const MAX_LINES = 3;
const d10 = (v?: string | null) => (v ? v.slice(0, 10) : null);
const br = (v?: string | null) => {
  const d = d10(v);
  return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '';
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Dias e noites da viagem pelas datas do roteiro. */
export function tripLength(trip?: Pick<Trip, 'start_date' | 'end_date'> | null): { days: number; nights: number } | null {
  const s = d10(trip?.start_date);
  const e = d10(trip?.end_date);
  if (!s || !e || e < s) return null;
  const nights = Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86400000);
  return { days: nights + 1, nights };
}

function statusLine(list: PackageItem[]): string | null {
  const paid = list.filter((i) => i.status === 'pago').length;
  const booked = list.filter((i) => i.status === 'reservado').length;
  const planned = list.length - paid - booked;
  const parts = [
    paid ? plural(paid, 'pago', 'pagos') : '',
    booked ? plural(booked, 'reservado', 'reservados') : '',
    planned ? plural(planned, 'planejado', 'planejados') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function itemLine(i: PackageItem): string {
  if (i.category_id === 1) {
    const leg = i.trip_leg === 'ida' ? 'Ida' : i.trip_leg === 'volta' ? 'Volta' : '';
    const when = br(i.start_at);
    return [leg, when, i.title].filter(Boolean).join(' · ');
  }
  if (i.category_id === 2) {
    const range = i.start_at && i.end_at ? `${br(i.start_at)} a ${br(i.end_at)}` : '';
    return [i.title, range].filter(Boolean).join(' · ');
  }
  return i.title;
}

function legOrder(i: PackageItem) {
  return i.trip_leg === 'ida' ? 0 : i.trip_leg === 'volta' ? 1 : 2;
}

/** As 11 áreas na ordem da tela, com o resumo de cada uma. */
export function buildAreaSummaries(items: PackageItem[], trip: Trip | null): AreaSummary[] {
  const budget = summarizeBudget(items, Number(trip?.budget_limit ?? 0));
  const days = calendarDays(items, trip);
  const scheduled = withCalendarCopies(items).filter((i) => i.cal_date);

  return PACKAGE_AREAS.map((cat) => {
    const base = { id: cat.id, number: areaNumber(cat.id), title: cat.title };
    let list = items.filter((i) => i.category_id === cat.id);

    if (cat.id === 8) {
      const busy = new Set(scheduled.map((i) => d10(i.cal_date))).size;
      return {
        ...base,
        value: days.length ? plural(days.length, 'dia', 'dias') : '—',
        lines: days.length
          ? [`${plural(scheduled.length, 'atividade', 'atividades')} na agenda`, `${plural(busy, 'dia planejado', 'dias planejados')} de ${days.length}`]
          : ['Sem datas definidas ainda'],
        more: 0,
        status: null,
        empty: days.length === 0,
      };
    }

    if (cat.id === 9) {
      const limit = Number(trip?.budget_limit ?? 0);
      const lines = [
        `Pago até agora: ${formatBRL(budget.paidTotal)}`,
        limit > 0
          ? budget.overBudget
            ? `Passou ${formatBRL(-budget.remaining)} do teto de ${formatBRL(limit)}`
            : `Teto ${formatBRL(limit)} · ${budget.usedPct}% usado`
          : 'Sem teto de gastos definido',
      ];
      const travelers = Number(trip?.travelers_count ?? 0);
      if (travelers > 1 && budget.projectedTotal > 0) lines.push(`Por pessoa: ${formatBRL(budget.projectedTotal / travelers)}`);
      return { ...base, value: formatBRL(budget.projectedTotal), lines, more: 0, status: null, empty: budget.projectedTotal === 0 };
    }

    if (cat.id === 10) {
      const docs = list.filter((i) => isDocItem(i) && !isDocHidden(i));
      const tasks = list.filter((i) => !isDocItem(i));
      const all = [...docs, ...tasks];
      const packed = all.filter((i) => isPacked(i)).length;
      const missing = all.filter((i) => !isPacked(i)).map((i) => i.title);
      return {
        ...base,
        value: all.length ? `${packed} de ${all.length}` : '—',
        lines: all.length
          ? missing.length
            ? missing.slice(0, MAX_LINES).map((t) => `Falta: ${t}`)
            : ['Tudo pronto para a viagem']
          : ['Nenhum documento marcado ainda'],
        more: Math.max(0, missing.length - MAX_LINES),
        status: null,
        empty: all.length === 0,
      };
    }

    if (cat.id === 1) list = [...list].sort((a, b) => legOrder(a) - legOrder(b) || String(a.start_at ?? '9').localeCompare(String(b.start_at ?? '9')));
    if (cat.id === 2) list = [...list].sort((a, b) => String(a.start_at ?? '9').localeCompare(String(b.start_at ?? '9')));

    const counted = BUDGET_CATEGORY_IDS.includes(cat.id);
    const total = counted ? list.filter(inBudget).reduce((s, i) => s + itemCost(i), 0) : 0;
    const value = !list.length
      ? '—'
      : counted
        ? formatBRL(Math.round(total * 100) / 100)
        : plural(list.length, 'lembrete', 'lembretes');
    return {
      ...base,
      value,
      lines: list.length ? list.slice(0, MAX_LINES).map(itemLine) : ['Nada adicionado ainda'],
      more: Math.max(0, list.length - MAX_LINES),
      status: counted ? statusLine(list) : null,
      empty: list.length === 0,
    };
  });
}

/** Roteiro dia a dia: chegada/partida/hospedagem e o que está na agenda de cada dia. */
export function buildDayPlans(items: PackageItem[], trip: Trip | null): DayPlan[] {
  const days = calendarDays(items, trip);
  const cal = withCalendarCopies(items).filter((i) => i.cal_date);
  return days.map((date) => ({
    date,
    label: dayLabel(date),
    anchors: anchorsForDay(items, date),
    items: cal
      .filter((i) => d10(i.cal_date) === date)
      .sort(sortDayItems)
      .map((i) => ({ time: timeLabel(i.cal_time), title: i.title })),
  }));
}
