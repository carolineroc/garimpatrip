'use client';
// Etapa 2b: formulário de novo item para Passeios, Deslocamento local, Alimentação
// e Dicas & Guias: nome, endereço (autocomplete), link, preço e observação.
// Só o nome é obrigatório; sem endereço o item fica no card e não vai ao calendário.
import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { parseMoney } from '@/lib/format';
import { LocationAutocomplete } from '@/components/package/LocationAutocomplete';
import { AREA_FORM_TEXT, TRANSPORT_KINDS, kindOption, normalizeUrl, type TransportKind } from '@/lib/itemKinds';
import type { PackageItem } from '@/types';
import { toast } from 'sonner'; // Etapa 3d
import { CurrencySelect } from '@/components/package/MoneyInput'; // Etapa 3d
import { BRL_ONLY, fxColumns, toBRL, withFx, type MoneyContext } from '@/lib/currency'; // Etapa 3d; R2b
import styles from '@/styles/Package.module.css';

type Place = { address: string; latitude: number; longitude: number; place_id: string };

interface Props {
  categoryId: number;
  onAdd: (payload: Partial<PackageItem>) => Promise<boolean>;
  /** Etapa 3d: moedas e cotações do pacote */
  money?: MoneyContext;
}

export function AddItemForm({ categoryId, onAdd, money = BRL_ONLY }: Props) {
  const [cur, setCur] = useState('BRL'); // Etapa 3d
  const isTransport = categoryId === 4;
  const [kind, setKind] = useState<TransportKind>('transfer');
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [dest, setDest] = useState<Place | null>(null);
  const [url, setUrl] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formKey, setFormKey] = useState(0); // zera os campos de endereço depois de salvar

  const text = AREA_FORM_TEXT[categoryId] ?? { name: 'Novo item', address: 'Endereço' };
  const opt = isTransport ? kindOption(kind) : undefined;
  const addressLabel = isTransport ? opt?.addressLabel ?? null : text.address;
  const destLabel = isTransport ? opt?.destLabel : undefined;

  const reset = () => {
    setTitle(''); setPlace(null); setDest(null); setUrl(''); setCost(''); setNotes('');
    setFormKey((k) => k + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    // Etapa 3d: valor digitado em outra moeda é convertido para reais
    const conv = toBRL(parseMoney(cost), cur, money.rates);
    if ('error' in conv) {
      toast.error('Não deu para converter o valor.', { description: conv.error, duration: 8000 });
      return;
    }
    let meta: Record<string, unknown> = {};
    if (isTransport) meta.kind = kind;
    if (destLabel && dest) {
      meta.dest_address = dest.address;
      meta.dest_lat = dest.latitude;
      meta.dest_lon = dest.longitude;
    }
    if (conv.fx) meta = withFx(meta, 'est', conv.fx); // Etapa 3d
    const payload: Partial<PackageItem> = {
      title: title.trim().slice(0, 200),
      estimated_cost: conv.brl ?? 0,
      external_url: normalizeUrl(url),
      notes: notes.trim() || null,
      meta_details: meta,
      ...(conv.fx ? fxColumns('est', conv.fx) : {}), // R2b: valor original também nas colunas
    };
    if (addressLabel && place) Object.assign(payload, place);
    setSaving(true);
    const ok = await onAdd(payload);
    setSaving(false);
    if (ok) reset();
  };

  return (
    <form className={styles.detailForm} onSubmit={submit}>
      {isTransport && (
        <select className="gt-input" value={kind} onChange={(e) => { setKind(e.target.value as TransportKind); setDest(null); }} aria-label="Tipo de deslocamento">
          {TRANSPORT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      )}
      <input
        className="gt-input"
        placeholder={isTransport ? opt?.example : text.name}
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Nome"
      />
      {addressLabel ? (
        <LocationAutocomplete key={`a-${formKey}-${kind}`} placeholder={addressLabel} onSelect={setPlace} />
      ) : (
        <span className={styles.dateHint}>Este tipo fica fora do calendário: informe só o valor.</span>
      )}
      {destLabel && (
        <LocationAutocomplete key={`d-${formKey}-${kind}`} placeholder={destLabel} onSelect={setDest} />
      )}
      {more && (
        <>
          <input className="gt-input" placeholder="Link (site do lugar ou onde você encontrou)" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" aria-label="Link" />
          <textarea className={`gt-input ${styles.notesInput}`} placeholder="Observação (horário de funcionamento, dica, reserva…)" value={notes} rows={2} onChange={(e) => setNotes(e.target.value)} aria-label="Observação" />
        </>
      )}
      <div className={styles.detailFormRow}>
        <button type="button" className={styles.moreToggle} onClick={() => setMore((m) => !m)}>
          {more ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {more ? 'Menos detalhes' : 'Link e observação'}
        </button>
        <input className={`gt-input ${styles.costInput}`} placeholder={`Previsto (${cur === 'BRL' ? 'R$' : cur})`} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} aria-label="Valor previsto" /> {/* Etapa 3c */}
        <CurrencySelect value={cur} currencies={money.currencies} onChange={setCur} /> {/* Etapa 3d */}
        <button type="submit" className="gt-btn gt-btn-dark gt-btn-sm" disabled={!title.trim() || saving} aria-label="Adicionar item">
          <Plus size={14} /> Adicionar
        </button>
      </div>
    </form>
  );
}
