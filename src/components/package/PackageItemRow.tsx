'use client';
// Uma linha editável do pacote: status, custos, local e exclusão.
// Etapa 1b: Transporte (área 1) marcado como Ida/Volta tem saída e chegada;
// Hospedagem (área 2) tem check-in e check-out.
import React, { useEffect, useState } from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import { parseMoney } from '@/lib/format';
import type { PackageItem, PackageStatus, TripLeg } from '@/types';
import styles from '@/styles/Package.module.css';
import { LocationAutocomplete } from '@/components/package/LocationAutocomplete';
import { ItemDetails } from '@/components/package/ItemDetails'; // Etapa 2b
import { hasDetails } from '@/lib/itemKinds';
import { CalendarControl, type CalendarActions } from '@/components/package/CalendarControl'; // Etapa 2d
import { budgetPatch, inBudget } from '@/lib/budget'; // Etapa 3a (checkbox); R2b
import { MoneyInput } from '@/components/package/MoneyInput'; // Etapa 3d
import { BRL_ONLY, fxColumns, readFx, type FxEntry, type MoneyContext } from '@/lib/currency'; // Etapa 3d; R2c
import { formatBRL } from '@/lib/format'; // Etapa 3d
import { priceFoundLabel } from '@/lib/samples'; // R6d

interface Props {
  item: PackageItem;
  onUpdate: (id: string, patch: Partial<PackageItem>) => Promise<boolean> | boolean | void;
  onDelete: (id: string) => void;
  /** Etapa 2d: dias da viagem e ações do calendário (só áreas que vão ao calendário) */
  calendar?: CalendarActions;
  /** Etapa 3d: moedas e cotações do pacote */
  money?: MoneyContext;
}

const toText = (n: number | null) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
/** "2026-12-10T08:30:00" -> "2026-12-10T08:30" (campo data e hora) */
const toDateTimeInput = (v?: string | null) => (v ? v.replace(' ', 'T').slice(0, 16) : '');
/** "2026-12-10T00:00:00" -> "2026-12-10" (campo só data) */
const toDateInput = (v?: string | null) => (v ? v.slice(0, 10) : '');

export function PackageItemRow({ item, onUpdate, onDelete, calendar, money = BRL_ONLY }: Props) { // Etapa 3d

  const isTransport = item.category_id === 1;
  const isHotel = item.category_id === 2;
  const toInput = isHotel ? toDateInput : toDateTimeInput;
  // Etapa 2d: rótulo do endereço no Transporte Principal
  const isFlight = (item.meta_details as Record<string, unknown> | undefined)?.category_code === 'flight';
  const placeLabel = item.trip_leg === 'ida'
    ? (isFlight ? 'Aeroporto de chegada no destino' : 'Local de chegada no destino')
    : item.trip_leg === 'volta'
      ? (isFlight ? 'Aeroporto de saída do destino' : 'Local de saída do destino')
      : isHotel ? 'Endereço da hospedagem' : 'Endereço (opcional)';
  const [startAt, setStartAt] = useState(toInput(item.start_at));
  const [endAt, setEndAt] = useState(toInput(item.end_at));

  // Etapa 1c3: se a data mudar por regra automática (ex.: chegada apagada), o campo atualiza
  useEffect(() => {
    setStartAt(toInput(item.start_at));
    setEndAt(toInput(item.end_at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.start_at, item.end_at]);

  /** Converte o valor do campo para o formato gravado no banco (ou null se vazio). */
  const toDb = (v: string) => (!v ? null : isHotel ? `${v}T00:00:00` : `${v}:00`);

  // Etapa 1c: se a regra de datas bloquear, o campo volta ao valor anterior
  const saveStart = async () => {
    const value = toDb(startAt);
    if (value === (item.start_at ?? null)) return;
    const ok = await onUpdate(item.id, { start_at: value });
    if (ok === false) setStartAt(toInput(item.start_at));
  };
  const saveEnd = async () => {
    const value = toDb(endAt);
    if (value === (item.end_at ?? null)) return;
    const ok = await onUpdate(item.id, { end_at: value });
    if (ok === false) setEndAt(toInput(item.end_at));
  };

  // Etapa 1c2: na hospedagem, confere e salva assim que a data é escolhida
  const pickDate = async (which: 'start' | 'end', v: string) => {
    if (which === 'start') setStartAt(v);
    else setEndAt(v);
    if (v && Number(v.slice(0, 4)) < 1900) return; // ainda digitando o ano
    const value = toDb(v);
    const prev = (which === 'start' ? item.start_at : item.end_at) ?? null;
    if (value === prev) return;
    const ok = await onUpdate(item.id, which === 'start' ? { start_at: value } : { end_at: value });
    if (ok === false) (which === 'start' ? setStartAt : setEndAt)(toInput(prev));
  };

  // Etapa 3a (checkbox): checkbox "Somar no orçamento" (R2b: coluna in_budget)
  const hasValue = Number(item.estimated_cost ?? 0) > 0 || Number(item.final_cost ?? 0) > 0;
  const counted = hasValue && inBudget(item);
  const setCounted = (v: boolean) => onUpdate(item.id, budgetPatch(v));
  /** Grava um valor; se o item estava sem valor e agora tem, marca "Somar no orçamento". */
  // Etapa 3d: também grava o valor original em outra moeda ou o apaga (R2c: só nas colunas)
  const saveCost = (patch: Partial<PackageItem>, which?: 'est' | 'fin', fx?: FxEntry | null) => {
    const next = { estimated_cost: item.estimated_cost, final_cost: item.final_cost, ...patch };
    const nowHasValue = Number(next.estimated_cost ?? 0) > 0 || Number(next.final_cost ?? 0) > 0;
    let extra: Partial<PackageItem> = which ? fxColumns(which, fx ?? null) : {};
    if (!hasValue && nowHasValue) extra = { ...extra, in_budget: true };
    return onUpdate(item.id, { ...patch, ...extra });
  };

  // Etapa 3d: Câmbio & Moedas guarda só lembretes (título + detalhe), sem valor
  if (item.category_id === 7) return <NoteRow item={item} onUpdate={onUpdate} onDelete={onDelete} />;

  return (
    <div className={styles.item}>
      <div className={styles.itemMain}>
        <span className={styles.itemTitle}>{item.title}</span>
        {item.external_url && (
          <a href={item.external_url} target="_blank" rel="noopener noreferrer" className={styles.itemLink} aria-label="Abrir no parceiro">
            <ExternalLink size={12} />
          </a>
        )}
      </div>
      {/* Etapa 2b: endereço simples só no Transporte e na Hospedagem; Passeios,
          Deslocamento, Alimentação e Dicas têm os detalhes completos */}
      {(isTransport || isHotel) && (
        <div className={styles.itemLocation}><span className={styles.fieldLabel}>{placeLabel}</span><LocationAutocomplete value={item.address} onSelect={(place) => onUpdate(item.id, place)} /></div>
      )}
      {hasDetails(item.category_id) && <ItemDetails item={item} onUpdate={onUpdate} />}
      {hasDetails(item.category_id) && calendar && <CalendarControl item={item} calendar={calendar} />}

      {isTransport && (
        <div className={styles.itemDates}>
          <label className={styles.dateField}>
            <span>Trecho</span>
            <select
              className="gt-input"
              value={item.trip_leg ?? ''}
              onChange={(e) => onUpdate(item.id, { trip_leg: (e.target.value || null) as TripLeg | null })}
            >
              <option value="">Outro trecho</option>
              <option value="ida">Ida (até o destino)</option>
              <option value="volta">Volta (saindo do destino)</option>
            </select>
          </label>
          {item.trip_leg ? (
            <>
              <label className={styles.dateField}>
                <span>Saída</span>
                <input type="datetime-local" className="gt-input" value={startAt} onChange={(e) => setStartAt(e.target.value)} onBlur={saveStart} />
              </label>
              <label className={styles.dateField}>
                <span>Chegada</span>
                <input type="datetime-local" className="gt-input" value={endAt} onChange={(e) => setEndAt(e.target.value)} onBlur={saveEnd} />
              </label>
            </>
          ) : (
            <span className={styles.dateHint}>Marque como Ida ou Volta para informar data e hora.</span>
          )}
        </div>
      )}

      {isHotel && (
        <div className={styles.itemDates}>
          <label className={styles.dateField}>
            <span>Check-in</span>
            <input type="date" className="gt-input" value={startAt} onChange={(e) => pickDate('start', e.target.value)} />
          </label>
          <label className={styles.dateField}>
            <span>Check-out</span>
            <input type="date" className="gt-input" value={endAt} onChange={(e) => pickDate('end', e.target.value)} />
          </label>
        </div>
      )}

      {/* Etapa 2c4: Volta de passagem ida e volta */}
      {isTransport && item.trip_leg === 'volta' && !Number(item.estimated_cost) &&
        String(item.notes || '').includes('incluído no item de Ida') && (
        <p className={styles.includedHint}>Valor incluído na passagem de Ida.</p>
      )}

      {/* R6d: hora em que o preço foi encontrado, até a passagem ser marcada como paga */}
      {isTransport && item.status !== 'pago' && Number(item.estimated_cost) > 0 && (() => {
        const meta = (item.meta_details ?? {}) as Record<string, unknown>;
        const found = priceFoundLabel((meta.price_found_at as string | undefined) ?? (isFlight ? item.created_at : null));
        return found ? <p className={styles.priceFound}>{found}. Pode mudar a qualquer momento.</p> : null;
      })()}

      <div className={styles.itemControls}>
        <select
          className={`gt-input ${styles.statusSelect} ${styles[`status_${item.status}`]}`}
          value={item.status}
          onChange={(e) => onUpdate(item.id, { status: e.target.value as PackageStatus })}
          aria-label="Status"
        >
          {/* Etapa 2c2: no Checklist o status vira tarefa */}
          <option value="planejado">{item.category_id === 10 ? 'A fazer' : 'Planejado'}</option>
          <option value="reservado">{item.category_id === 10 ? 'Em andamento' : 'Reservado'}</option>
          <option value="pago">{item.category_id === 10 ? 'Feito' : 'Pago'}</option>
        </select>
        {item.category_id !== 10 && (<>
        {/* Etapa 3d: valores com moeda (Real por padrão; em viagem internacional, Dólar e moeda local) */}
        <MoneyInput
          label="Previsto"
          valueBRL={item.estimated_cost}
          fx={readFx(item, 'est')}
          money={money}
          emptyAs={0}
          title="Quanto você acha que vai custar. Só conta se o valor final estiver vazio."
          onSave={(brl, fx) => saveCost({ estimated_cost: brl ?? 0 }, 'est', fx)}
        />
        <MoneyInput
          label="Valor final"
          valueBRL={item.final_cost}
          fx={readFx(item, 'fin')}
          money={money}
          emptyAs={null}
          title="Quanto custou de verdade. Quando preenchido, prevalece sobre o previsto."
          onSave={(brl, fx) => saveCost({ final_cost: brl }, 'fin', fx)}
        />
        <label className={`${styles.budgetCheck} ${hasValue ? '' : styles.budgetCheckOff}`} title={hasValue ? 'Desmarque para o valor não entrar no Total previsto' : 'Preencha o valor para somar no orçamento'}>
          <input type="checkbox" checked={counted} disabled={!hasValue} onChange={(e) => setCounted(e.target.checked)} />
          <span>Somar no orçamento</span>
        </label>
        </>)}
        <button type="button" className="gt-btn gt-btn-danger gt-btn-sm" onClick={() => onDelete(item.id)} aria-label="Excluir item">
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}

// Etapa 3d: lembrete do Câmbio & Moedas (ex.: "Troquei R$ 6.000 por US$ 1.000",
// "Pacote CVC em 12x"). Não tem valor e não soma no orçamento.
function NoteRow({ item, onUpdate, onDelete }: Pick<Props, 'item' | 'onUpdate' | 'onDelete'>) {
  const [notes, setNotes] = useState(item.notes ?? '');
  useEffect(() => { setNotes(item.notes ?? ''); }, [item.notes]);
  const oldValue = Number(item.final_cost ?? 0) || Number(item.estimated_cost ?? 0);
  return (
    <div className={styles.item}>
      <div className={styles.itemMain}>
        <span className={styles.itemTitle}>{item.title}</span>
        <button type="button" className={`gt-btn gt-btn-danger gt-btn-sm ${styles.noteDelete}`} onClick={() => onDelete(item.id)} aria-label="Excluir lembrete">
          <Trash2 size={13} />
        </button>
      </div>
      <textarea
        className={`gt-input ${styles.notesInput}`}
        placeholder="Detalhe (opcional)"
        rows={2}
        value={notes}
        maxLength={500}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => { const v = notes.trim() || null; if (v !== (item.notes ?? null)) onUpdate(item.id, { notes: v }); }}
        aria-label="Detalhe do lembrete"
      />
      {oldValue > 0 && (
        <p className={styles.dateHint}>
          Este lembrete tinha um valor ({formatBRL(oldValue)}) que não entra mais no orçamento. Se for um gasto, cadastre em Seguros e Outros Gastos.
        </p>
      )}
    </div>
  );
}
