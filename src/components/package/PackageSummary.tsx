'use client';
// R6: modo resumido do Meu Pacote. Panorama compacto das 11 áreas para passar o olho rápido.
// É o modo que abre primeiro (quando o pacote já tem itens). Para mexer: botão "Editar pacote".
import { PACKAGE_AREAS, areaNumber } from '@/lib/categories';
import { itemCost, inBudget, type BudgetSummary } from '@/lib/budget';
import { formatBRL } from '@/lib/format';
import { brDate } from '@/lib/tripDates';
import { dayLabel, sortDayItems, timeLabel } from '@/lib/calendar';
import { isDocHidden, isDocItem, isPacked } from '@/lib/documents';
import type { PackageItem, PackageStatus, Trip } from '@/types';
import styles from '@/styles/Package.module.css';

const MAX_LINES = 6;
const STATUS_TEXT: Record<PackageStatus, string> = { planejado: 'Planejado', reservado: 'Reservado', pago: 'Pago' };

const hm = (v?: string | null) => (v && v.length >= 16 ? v.replace(' ', 'T').slice(11, 16) : '');
const when = (v?: string | null) => [brDate(v).slice(0, 5), hm(v)].filter(Boolean).join(' ');

interface Line {
  key: string;
  text: string;
  status?: PackageStatus;
  value?: string;
  muted?: boolean;
}

export function PackageSummary({
  trip,
  items,
  summary,
  days,
  calItems,
  currencies,
  onEdit,
}: {
  trip: Trip;
  items: PackageItem[];
  summary: BudgetSummary;
  days: string[];
  calItems: PackageItem[];
  currencies: string[];
  onEdit: () => void;
}) {
  const linesFor = (catId: number): Line[] => {
    const own = items.filter((i) => i.category_id === catId && !isDocItem(i));
    const cost = (i: PackageItem) => {
      const v = itemCost(i);
      return v > 0 ? `${formatBRL(v)}${inBudget(i) ? '' : ' (fora)'}` : undefined;
    };

    if (catId === 8) {
      if (days.length === 0) return [{ key: 'x', text: 'Sem datas: informe a Ida e a Volta.', muted: true }];
      return days.map((d) => {
        const list = calItems.filter((i) => i.cal_date?.slice(0, 10) === d).sort(sortDayItems);
        const text = list.length
          ? list.map((i) => `${i.cal_time ? `${timeLabel(i.cal_time)} ` : ''}${i.title}`).join(' · ')
          : 'livre';
        return { key: d, text: `${dayLabel(d)}: ${text}`, muted: list.length === 0 };
      });
    }
    if (catId === 9) {
      const limit = Number(trip.budget_limit) || 0;
      const lines: Line[] = [
        { key: 'p', text: 'Total previsto', value: formatBRL(summary.projectedTotal) },
        { key: 'g', text: 'Já pago', value: formatBRL(summary.paidTotal) },
      ];
      if (limit > 0) {
        lines.push({
          key: 't',
          text: summary.overBudget ? 'Acima do teto' : 'Disponível no teto',
          value: formatBRL(Math.abs(summary.remaining)),
        });
      }
      if (summary.excludedCount > 0) {
        lines.push({ key: 'e', text: `${summary.excludedCount} item(ns) fora do orçamento`, value: formatBRL(summary.excludedTotal), muted: true });
      }
      return lines;
    }
    if (catId === 10) {
      const docs = items.filter((i) => isDocItem(i) && !isDocHidden(i));
      const lines: Line[] = [];
      if (docs.length) {
        lines.push({ key: 'd', text: `Documentos na bolsa: ${docs.filter(isPacked).length} de ${docs.length}` });
      }
      own.forEach((i) => lines.push({ key: i.id, text: `${i.status === 'pago' ? '☑' : '☐'} ${i.title}` }));
      return lines;
    }
    if (catId === 7 && own.length === 0) {
      return [{ key: 'c', text: `Moedas do pacote: ${currencies.join(', ')}`, muted: true }];
    }

    const sorted = catId === 1
      ? [...own].sort((a, b) => legRank(a) - legRank(b) || String(a.start_at || '9').localeCompare(String(b.start_at || '9')))
      : catId === 2
        ? [...own].sort((a, b) => String(a.start_at || '9').localeCompare(String(b.start_at || '9')))
        : own;
    return sorted.map((i) => {
      let text = i.title;
      if (catId === 1) {
        const leg = i.trip_leg === 'ida' ? 'Ida' : i.trip_leg === 'volta' ? 'Volta' : '';
        const times = [when(i.start_at), when(i.end_at)].filter(Boolean).join(' → ');
        text = [leg, i.title, times].filter(Boolean).join(' · ');
      } else if (catId === 2 && (i.start_at || i.end_at)) {
        text = `${i.title} · ${brDate(i.start_at).slice(0, 5) || '?'} a ${brDate(i.end_at).slice(0, 5) || '?'}`;
      } else if (i.cal_date) {
        text = `${i.title} · ${dayLabel(i.cal_date)}`;
      }
      return { key: i.id, text, status: i.status, value: catId === 7 ? undefined : cost(i) };
    });
  };

  const areas = [...PACKAGE_AREAS].sort((a, b) => areaNumber(a.id) - areaNumber(b.id));

  return (
    <section className={styles.compact} aria-label="Resumo do pacote">
      <div className={styles.compactHead}>
        <h2>Resumo do pacote</h2>
        <button type="button" className="gt-btn gt-btn-dark gt-btn-sm" onClick={onEdit}>
          ✏️ Editar pacote
        </button>
      </div>
      <div className={styles.compactGrid}>
        {areas.map((cat) => {
          const lines = linesFor(cat.id);
          const shown = lines.slice(0, cat.id === 8 ? 14 : MAX_LINES);
          const hidden = lines.length - shown.length;
          const total = summary.byCategory[cat.id];
          return (
            <div key={cat.id} className={`${styles.compactArea} ${cat.id === 8 ? styles.compactWide : ''}`} style={{ borderLeftColor: cat.border }}>
              <div className={styles.compactAreaHead}>
                <span className={styles.compactNum} style={{ background: cat.bg, color: cat.color }}>{areaNumber(cat.id)}</span>
                <span className={styles.compactTitle}>{cat.title}</span>
                {total ? <span className={styles.compactTotal}>{formatBRL(total)}</span> : null}
              </div>
              {shown.length === 0 ? (
                <p className={styles.compactEmpty}>Nada ainda</p>
              ) : (
                <ul className={styles.compactList}>
                  {shown.map((l) => (
                    <li key={l.key} className={l.muted ? styles.compactMuted : undefined} title={l.text}>
                      {l.status && <span className={`${styles.dot} ${styles[`dot_${l.status}`]}`} title={STATUS_TEXT[l.status]} />}
                      <span className={styles.compactText}>{l.text}</span>
                      {l.value && <span className={styles.compactValue}>{l.value}</span>}
                    </li>
                  ))}
                  {hidden > 0 && <li className={styles.compactMuted}>+ {hidden} no modo de edição</li>}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className={styles.compactLegend}>
        <span className={`${styles.dot} ${styles.dot_planejado}`} /> Planejado
        <span className={`${styles.dot} ${styles.dot_reservado}`} /> Reservado
        <span className={`${styles.dot} ${styles.dot_pago}`} /> Pago
      </p>
    </section>
  );
}

const legRank = (i: PackageItem) => (i.trip_leg === 'ida' ? 0 : i.trip_leg === 'volta' ? 1 : 2);
