'use client';
// Etapa 4f: "Plano B se chover" em cada item de Passeios & Atrações.
// Frase curta (principal) e, se quiser, outro item do mesmo card.
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, CloudRain } from 'lucide-react';
import type { PackageItem } from '@/types';
import { RAIN_TEXT_MAX, isRainReserve, metaWithRainPlan, rainItemOf, rainParentsOf, rainPlanOf } from '@/lib/rainPlan';
import styles from '@/styles/Package.module.css';

interface Props {
  item: PackageItem;
  /** Itens do mesmo card (inclui o próprio item) */
  siblings: PackageItem[];
  onUpdate: (id: string, patch: Partial<PackageItem>) => Promise<boolean> | boolean | void;
}

export function RainPlanField({ item, siblings, onUpdate }: Props) {
  const plan = rainPlanOf(item);
  const bItem = rainItemOf(item, siblings);
  const parents = rainParentsOf(item, siblings);
  const reserve = isRainReserve(item, siblings);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(plan?.text ?? '');
  useEffect(() => setText(plan?.text ?? ''), [plan?.text]);

  // Opções: outros itens do card que não apontam para este item como Plano B
  const options = siblings.filter((o) => o.id !== item.id && rainPlanOf(o)?.id !== item.id);
  const save = (next: { id?: string | null; text?: string | null }) => {
    const merged = { id: 'id' in next ? next.id ?? null : bItem?.id ?? null, text: 'text' in next ? next.text ?? null : plan?.text ?? null };
    onUpdate(item.id, { meta_details: metaWithRainPlan(item, merged) });
  };

  const summary = [bItem?.title, plan?.text].filter(Boolean).join(' · ');

  return (
    <div className={styles.rainBox}>
      {parents.length > 0 && (
        <p className={styles.rainReserve}>
          <CloudRain size={12} /> Plano B de {parents.map((p) => p.title).join(', ')}
          {reserve ? '. Fica fora da organização automática; arraste para o calendário se for usar.' : '.'}
        </p>
      )}
      <button type="button" className={styles.moreToggle} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        <CloudRain size={13} /> {summary ? `Plano B se chover: ${summary}` : 'Plano B se chover'}
      </button>
      {open && (
        <div className={styles.rainFields}>
          <input
            className="gt-input"
            value={text}
            maxLength={RAIN_TEXT_MAX}
            placeholder="Ex.: museu coberto perto do hotel, shopping X"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            onBlur={() => { const v = text.trim() || null; if (v !== (plan?.text ?? null)) save({ text: v }); }}
            aria-label="Frase do Plano B"
          />
          {options.length > 0 && (
          <select
            className="gt-input"
            value={bItem?.id ?? ''}
            onChange={(e) => save({ id: e.target.value || null })}
            aria-label="Item do Plano B"
          >
            <option value="">ou use um item deste card (opcional)</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.title}</option>
            ))}
          </select>
          )}
          {plan && (
            <button type="button" className={styles.linkButton} onClick={() => { setText(''); save({ id: null, text: null }); }}>
              Remover Plano B
            </button>
          )}
        </div>
      )}
    </div>
  );
}
