'use client';
// R6: edição dos dados da viagem no topo do Meu Pacote (antes ficava em Minhas Viagens).
// Nome, status, datas, viajantes e teto. Se as datas ficarem diferentes das passagens
// (Ida e Volta do Transporte), um aviso pergunta qual período manter.
import { useState } from 'react';
import { toast } from 'sonner';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withFreshSession } from '@/lib/supabase/session';
import { brDate, getTripWindow } from '@/lib/tripDates';
import { parseMoney } from '@/lib/format';
import type { PackageItem, Trip, TripStatus } from '@/types';
import styles from '@/styles/Package.module.css';

const STATUS_LABEL: Record<TripStatus, string> = {
  planejamento: 'Planejamento',
  reservado: 'Reservado',
  concluido: 'Concluída',
  arquivado: 'Arquivada',
};

export function TripHeaderEditor({
  supabase,
  trip,
  items,
  onSaved,
  onClose,
}: {
  supabase: SupabaseClient;
  trip: Trip;
  items: PackageItem[];
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(trip.title);
  const [status, setStatus] = useState<TripStatus>(trip.status);
  const [start, setStart] = useState(trip.start_date?.slice(0, 10) ?? '');
  const [end, setEnd] = useState(trip.end_date?.slice(0, 10) ?? '');
  const [travelers, setTravelers] = useState(String(trip.travelers_count ?? 1));
  const [budget, setBudget] = useState(Number(trip.budget_limit) > 0 ? String(trip.budget_limit).replace('.', ',') : '');
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return toast.error('Dê um nome para a viagem.');
    if (start && end && end < start) return toast.error('A volta precisa ser depois da ida.');
    const budgetNum = budget.trim() ? parseMoney(budget) : 0;
    if (budgetNum === null || budgetNum < 0) return toast.error('Teto inválido.', { description: 'Use só números, por exemplo 4500 ou 4.500,00.' });

    const patch = {
      title: title.trim().slice(0, 150),
      status,
      start_date: start || null,
      end_date: end || null,
      travelers_count: Math.min(50, Math.max(1, Number(travelers) || 1)),
      budget_limit: budgetNum,
    };
    setSaving(true);
    const { error } = await withFreshSession(supabase, () => supabase.from('trips').update(patch).eq('id', trip.id));
    setSaving(false);
    if (error) {
      toast.error('Não foi possível salvar a viagem.', { description: error.message });
      return;
    }
    await onSaved();
    toast.success('Dados da viagem salvos.');
    onClose();

    // Datas diferentes das passagens: a pessoa escolhe qual período manter
    const datesChanged = patch.start_date !== (trip.start_date ?? null) || patch.end_date !== (trip.end_date ?? null);
    const w = getTripWindow(items);
    if (datesChanged && w.tripStart && w.tripEnd && (patch.start_date !== w.tripStart || patch.end_date !== w.tripEnd)) {
      toast('Datas diferentes das passagens', {
        id: `trip-dates-${trip.id}`,
        duration: Infinity,
        className: 'gt-toast-choice',
        description: `Você escolheu ${brDate(patch.start_date) || 'sem data'} a ${brDate(patch.end_date) || 'sem data'}. As passagens (Ida e Volta) são de ${brDate(w.tripStart)} a ${brDate(w.tripEnd)}. Qual período manter?`,
        action: {
          label: 'Usar das passagens',
          onClick: async () => {
            const r = await withFreshSession(supabase, () =>
              supabase.from('trips').update({ start_date: w.tripStart, end_date: w.tripEnd }).eq('id', trip.id),
            );
            if (r.error) toast.error('Não foi possível atualizar as datas.', { description: r.error.message });
            else {
              await onSaved();
              toast.success('Datas das passagens mantidas.');
            }
          },
        },
        cancel: { label: 'Manter as minhas', onClick: () => {} },
      });
    }
  };

  return (
    <form className={styles.tripEditor} onSubmit={save}>
      <label className="gt-label">
        Nome da viagem
        <input className="gt-input" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="gt-label">
        Status
        <select className="gt-input" value={status} onChange={(e) => setStatus(e.target.value as TripStatus)}>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      <label className="gt-label">
        Ida
        <input className="gt-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <label className="gt-label">
        Volta
        <input className="gt-input" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
      </label>
      <label className="gt-label">
        Viajantes
        <input className="gt-input" type="number" min={1} max={50} value={travelers} onChange={(e) => setTravelers(e.target.value)} />
      </label>
      <label className="gt-label">
        Teto (R$)
        <input className="gt-input" inputMode="decimal" value={budget} placeholder="Sem teto" onChange={(e) => setBudget(e.target.value)} />
      </label>
      <div className={styles.tripEditorActions}>
        <button type="button" className="gt-btn gt-btn-light gt-btn-sm" onClick={onClose} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" className="gt-btn gt-btn-dark gt-btn-sm" disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
