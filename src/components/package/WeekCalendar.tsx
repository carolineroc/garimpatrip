'use client';
// Etapa 2e: calendário semanal estilo Roterin (um dia por coluna, cards arrastáveis).
// - Desktop: todos os dias lado a lado; se não couberem, a faixa rola na horizontal.
// - Celular: um dia por tela, deslizando para o lado.
// - Arrastar muda o dia e a ordem. Soltar na bandeja tira do calendário (o item não é apagado).
// - Lápis: horário de início e duração. Âncoras (chegada, partida, hotel) ficam fixas.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, CloudRain, Copy, GripVertical, Inbox, Pencil, Trash2, X } from 'lucide-react';
import { isRainReserve, rainItemOf, rainParentsOf, rainPlanOf, swappedFor } from '@/lib/rainPlan'; // Etapa 4f
import { isCopy } from '@/lib/calendarCopies'; // Etapa 4c
import { MonthCalendar } from '@/components/package/MonthCalendar'; // Etapa 2f
import {
  DURATION_OPTIONS,
  anchorsForDay,
  dayLabel,
  durationLabel,
  endTimeLabel,
  orderDayItems,
  timeLabel,
  timeProblemFor,
  type TimeLimits,
} from '@/lib/calendar';
import { CALENDAR_CATEGORY_IDS, areaNumber, categoryById } from '@/lib/categories';
import { calendarBlocker } from '@/lib/itemKinds';
import type { PackageItem } from '@/types';
import styles from '@/styles/Package.module.css';

const TRAY = 'tray';
const dayKey = (d: string) => `day:${d}`;
const dateOf = (i: PackageItem) => (i.cal_date ? String(i.cal_date).slice(0, 10) : null);

/** Uma mudança a gravar no banco. */
export interface CalendarChange {
  id: string;
  cal_date: string | null;
  cal_order: number | null;
  cal_time?: string | null;
  cal_duration_min?: number | null;
}

interface Props {
  days: string[];
  items: PackageItem[];
  limits: (date: string) => TimeLimits;
  onArrange: (changes: CalendarChange[]) => Promise<boolean>;
  /** Etapa 4b: grava a frase curta do cardzinho */
  onNote?: (item: PackageItem, text: string) => Promise<boolean>;
  /** Etapa 4c: duplicar o cardzinho / excluir uma cópia */
  onDuplicate?: (item: PackageItem) => Promise<boolean>;
  onDeleteCopy?: (item: PackageItem) => Promise<boolean>;
  /** Etapa 4f: trocar pelo Plano B / destrocar */
  onRainSwap?: (item: PackageItem) => Promise<boolean>;
  onRainUndo?: (item: PackageItem) => Promise<boolean>;
}

export function WeekCalendar({ days, items, limits, onArrange, onNote, onDuplicate, onDeleteCopy, onRainSwap, onRainUndo }: Props) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(true);
  const [view, setView] = useState<'semana' | 'mes'>('semana'); // Etapa 2f

  // Setas aparecem só quando há dias escondidos para um dos lados
  const updateArrows = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateArrows);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateArrows, days.length, items.length, view]);

  const scrollDays = (dir: 1 | -1) => {
    const el = gridRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, el.clientWidth * 0.8), behavior: 'smooth' });
  };

  // "No calendário · Sáb 13" (botão nos cards) rola até o dia certo
  useEffect(() => {
    const go = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      setView('semana'); // Etapa 2f: abre a semana mesmo se estiver no mês
      setTimeout(() => document.getElementById(`cal-day-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }), 120);
    };
    window.addEventListener('garimpa:cal-goto', go);
    return () => window.removeEventListener('garimpa:cal-goto', go);
  }, []);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // No celular: segure o card um instante para arrastar (deslizar rápido rola a tela)
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Colunas: dia -> ids na ordem; bandeja -> itens com endereço fora do calendário
  const columns = useMemo(() => {
    const map: Record<string, PackageItem[]> = {};
    days.forEach((d) => {
      map[dayKey(d)] = orderDayItems(items.filter((i) => dateOf(i) === d));
    });
    map[TRAY] = items.filter((i) => {
      if (!CALENDAR_CATEGORY_IDS.includes(i.category_id) || calendarBlocker(i)) return false;
      const d = dateOf(i);
      return !d || !days.includes(d);
    });
    return map;
  }, [days, items]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const containerOf = (id: string): string | null => {
    if (id === TRAY || id.startsWith('day:')) return id;
    for (const [key, list] of Object.entries(columns)) if (list.some((i) => i.id === id)) return key;
    return null;
  };

  const onDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
    setEditingId(null);
  };

  const onDragEnd = async (e: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const id = String(active.id);
    const from = containerOf(id);
    const to = containerOf(String(over.id));
    const item = byId.get(id);
    if (!from || !to || !item) return;

    // Soltou na bandeja: tira do calendário
    if (to === TRAY) {
      if (from === TRAY) return;
      const ok = await onArrange([{ id, cal_date: null, cal_order: null, cal_time: null, cal_duration_min: null }]);
      if (ok) toast.info('Saiu do calendário.', { description: isCopy(item) ? 'A cópia ficou na bandeja: pode voltar a um dia ou ser excluída.' : `${item.title.slice(0, 60)} continua no card.` }); // Etapa 4c
      return;
    }

    const date = to.slice(4);
    const target = columns[to].filter((i) => i.id !== id);
    let index = target.length;
    if (String(over.id) !== to) {
      const overIndex = columns[to].findIndex((i) => i.id === String(over.id));
      if (overIndex >= 0) {
        index = overIndex;
        // mesma coluna, descendo: o item passa a ocupar o lugar de quem estava embaixo
        const oldIndex = columns[to].findIndex((i) => i.id === id);
        if (from === to && oldIndex >= 0 && oldIndex < overIndex) index = overIndex;
      }
    }
    if (from === to && columns[to].findIndex((i) => i.id === id) === index) return;
    const ordered = [...target.slice(0, index), item, ...target.slice(index)];

    // Horário: continua se fizer sentido no novo lugar; senão é apagado
    let time = item.cal_time ? timeLabel(item.cal_time) : null;
    let reason = '';
    if (time) {
      const lim = limits(date);
      const problem = timeProblemFor(lim, time);
      const pos = ordered.findIndex((i) => i.id === id);
      const before = ordered.slice(0, pos).reverse().find((i) => i.cal_time);
      const after = ordered.slice(pos + 1).find((i) => i.cal_time);
      const outOfOrder =
        (before && timeLabel(before.cal_time) > time) || (after && timeLabel(after.cal_time) < time);
      if (problem) reason = problem.toLowerCase();
      else if (outOfOrder) reason = 'ficou fora da ordem dos horários do dia';
      if (reason) time = null;
    }

    const changes: CalendarChange[] = ordered.map((i, n) => ({
      id: i.id,
      cal_date: date,
      cal_order: n + 1,
      ...(i.id === id ? { cal_time: time ? `${time}:00` : null } : {}),
    }));
    const ok = await onArrange(changes);
    if (!ok) return;
    if (reason) {
      toast.info(`Horário de ${item.title.slice(0, 50)} removido.`, {
        duration: 8000,
        description: `O horário ${reason}. Use o lápis para escolher um novo.`,
      });
    } else if (from !== to) {
      toast.success(`${item.title.slice(0, 60)}: ${dayLabel(date)}.`);
    }
  };

  // Lápis: salvar horário e duração (e reposicionar o card pela hora)
  const saveTime = async (item: PackageItem, time: string, duration: number | null) => {
    const date = dateOf(item);
    if (!date) return false;
    const problem = timeProblemFor(limits(date), time || null);
    if (problem) {
      toast.error(`${problem}.`, { description: 'Escolha um horário entre a chegada ao destino e a partida do destino.' });
      return false;
    }
    const column = columns[dayKey(date)] ?? [];
    const rest = column.filter((i) => i.id !== item.id);
    const current = column.findIndex((i) => i.id === item.id);
    let pos = current >= 0 ? current : rest.length;
    if (time) {
      const firstLater = rest.findIndex((i) => i.cal_time && timeLabel(i.cal_time) > time);
      if (firstLater >= 0) pos = firstLater;
      else {
        let lastTimed = -1;
        rest.forEach((i, n) => { if (i.cal_time) lastTimed = n; });
        pos = lastTimed >= 0 ? lastTimed + 1 : Math.min(pos, rest.length);
      }
    }
    pos = Math.max(0, Math.min(pos, rest.length));
    const ordered = [...rest.slice(0, pos), item, ...rest.slice(pos)];
    const changes: CalendarChange[] = ordered.map((i, n) => ({
      id: i.id,
      cal_date: date,
      cal_order: n + 1,
      ...(i.id === item.id ? { cal_time: time ? `${time}:00` : null, cal_duration_min: duration } : {}),
    }));
    const ok = await onArrange(changes);
    if (ok) setEditingId(null);
    return ok;
  };

  const removeItem = async (item: PackageItem) => {
    const ok = await onArrange([{ id: item.id, cal_date: null, cal_order: null, cal_time: null, cal_duration_min: null }]);
    if (ok) toast.info('Saiu do calendário.', { description: isCopy(item) ? 'A cópia ficou na bandeja: pode voltar a um dia ou ser excluída.' : `${item.title.slice(0, 60)} continua no card.` }); // Etapa 4c
  };

  if (days.length === 0) {
    return (
      <p className={styles.calendarSoon}>
        Defina as datas da viagem (Ida e Volta no Transporte Principal) para montar o calendário.
      </p>
    );
  }

  const active = activeId ? byId.get(activeId) : null;

  // Etapa 2f: clicar num dia do mês abre a semana já nesse dia
  const pickDay = (d: string) => {
    setView('semana');
    setTimeout(() => document.getElementById(`cal-day-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }), 120);
  };

  return (
    <div className={styles.calViewWrap}>
      <div className={styles.calViewToggle} role="group" aria-label="Visão do calendário">
        <button type="button" aria-pressed={view === 'semana'} onClick={() => setView('semana')}>Semana</button>
        <button type="button" aria-pressed={view === 'mes'} onClick={() => setView('mes')}>Mês</button>
      </div>
      {view === 'mes' ? (
        <MonthCalendar days={days} items={items} onPickDay={pickDay} />
      ) : (
    <NoteCtx.Provider value={onNote ?? null}>{/* Etapa 4b */}
    <CopyCtx.Provider value={onDuplicate && onDeleteCopy ? { duplicate: onDuplicate, remove: onDeleteCopy } : null}>{/* Etapa 4c */}
    <RainCtx.Provider value={onRainSwap && onRainUndo ? { items, swap: onRainSwap, undo: onRainUndo } : null}>{/* Etapa 4f */}
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className={styles.wkWrap}>
        <Tray items={columns[TRAY]} days={days} open={trayOpen} onToggle={() => setTrayOpen((o) => !o)} />

        <div className={styles.wkNav}>
          <button type="button" className="gt-btn gt-btn-sm" onClick={() => scrollDays(-1)} disabled={!canLeft} aria-label="Dias anteriores">
            <ChevronLeft size={14} />
          </button>
          <span className={styles.wkNavLabel}>
            {days.length} {days.length === 1 ? 'dia' : 'dias'} · {dayLabel(days[0])} a {dayLabel(days[days.length - 1])}
          </span>
          <button type="button" className="gt-btn gt-btn-sm" onClick={() => scrollDays(1)} disabled={!canRight} aria-label="Próximos dias">
            <ChevronRight size={14} />
          </button>
        </div>
        <p className={styles.wkHint}>
          Arraste os cards para trocar o dia ou a ordem (no celular, segure o card antes de arrastar). Solte na bandeja para tirar do calendário.{canLeft || canRight ? ' Role para o lado (ou use as setas) para ver os outros dias.' : ''}
        </p>

        <div ref={gridRef} className={styles.wkGrid} onScroll={updateArrows}>
          {days.map((d) => (
            <DayColumn
              key={d}
              date={d}
              items={columns[dayKey(d)] ?? []}
              allItems={items}
              limits={limits(d)}
              editingId={editingId}
              onEdit={setEditingId}
              onSaveTime={saveTime}
              onRemove={removeItem}
            />
          ))}
        </div>
      </div>

      <DragOverlay>{active ? <CardBody item={active} overlay /> : null}</DragOverlay>
    </DndContext>
    </RainCtx.Provider>
    </CopyCtx.Provider>
    </NoteCtx.Provider>
      )}
    </div>
  );
}

function Tray({ items, days, open, onToggle }: { items: PackageItem[]; days: string[]; open: boolean; onToggle: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <div ref={setNodeRef} className={`${styles.wkTray} ${isOver ? styles.wkOver : ''}`}>
      <button type="button" className={styles.wkTrayHead} onClick={onToggle}>
        <Inbox size={14} />
        Guardados nos cards, fora do calendário ({items.length})
        <span className={styles.wkTrayToggle}>{open ? 'esconder' : 'mostrar'}</span>
      </button>
      {open && (
        <SortableContext id={TRAY} items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <div className={styles.wkTrayList}>
            {items.length === 0 && (
              <span className={styles.calEmpty}>Nada aqui. Itens dos cards que não estão no calendário aparecem nesta bandeja.</span>
            )}
            {items.map((i) => {
              const d = dateOf(i);
              return <SortableCard key={i.id} item={i} compact note={d && !days.includes(d) ? `Fora do período (${dayLabel(d)})` : undefined} />;
            })}
          </div>
        </SortableContext>
      )}
    </div>
  );
}

interface DayProps {
  date: string;
  items: PackageItem[];
  allItems: PackageItem[];
  limits: TimeLimits;
  editingId: string | null;
  onEdit: (id: string | null) => void;
  onSaveTime: (item: PackageItem, time: string, duration: number | null) => Promise<boolean>;
  onRemove: (item: PackageItem) => void;
}

function DayColumn({ date, items, allItems, limits, editingId, onEdit, onSaveTime, onRemove }: DayProps) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey(date) });
  const anchors = anchorsForDay(allItems, date);
  const top = anchors.filter((a) => !a.startsWith('Partida'));
  const bottom = anchors.filter((a) => a.startsWith('Partida'));
  return (
    <div ref={setNodeRef} id={`cal-day-${date}`} className={`${styles.wkDay} ${isOver ? styles.wkOver : ''}`}>
      <div className={styles.wkDayHead}>
        <strong>{dayLabel(date)}</strong>
        <span>{items.length > 0 ? `${items.length} ${items.length === 1 ? 'item' : 'itens'}` : 'Dia livre'}</span>
      </div>
      {top.map((a) => <span key={a} className={styles.wkAnchor}>{a}</span>)}
      <SortableContext id={dayKey(date)} items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div className={styles.wkList}>
          {items.map((i) => (
            <SortableCard
              key={i.id}
              item={i}
              problem={timeProblemFor(limits, i.cal_time)}
              limits={limits}
              editing={editingId === i.id}
              onEdit={onEdit}
              onSaveTime={onSaveTime}
              onRemove={onRemove}
            />
          ))}
          {items.length === 0 && <span className={styles.wkDrop}>Solte um card aqui</span>}
        </div>
      </SortableContext>
      {bottom.map((a) => <span key={a} className={styles.wkAnchor}>{a}</span>)}
    </div>
  );
}

interface CardProps {
  item: PackageItem;
  compact?: boolean;
  note?: string;
  problem?: string | null;
  limits?: TimeLimits;
  editing?: boolean;
  onEdit?: (id: string | null) => void;
  onSaveTime?: (item: PackageItem, time: string, duration: number | null) => Promise<boolean>;
  onRemove?: (item: PackageItem) => void;
}

function SortableCard(props: CardProps) {
  const { item, editing } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: editing });
  const style: React.CSSProperties = { transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : 1 };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className={styles.wkCardWrap}>
      <CardBody {...props} />
    </div>
  );
}

function CardBody({ item, compact, note, problem, limits, editing, onEdit, onSaveTime, onRemove, overlay }: CardProps & { overlay?: boolean }) {
  const cat = categoryById(item.category_id);
  const time = timeLabel(item.cal_time);
  const end = endTimeLabel(item.cal_time, item.cal_duration_min);
  const dur = durationLabel(item.cal_duration_min);
  return (
    <div
      className={`${styles.wkCard} ${compact ? styles.wkCardCompact : ''} ${overlay ? styles.wkCardOverlay : ''}`}
      style={{ background: cat?.bg, borderColor: cat?.border }}>
      <div className={styles.wkCardTop}>
        <GripVertical size={13} className={styles.wkGrip} aria-hidden />
        <span className={styles.wkTime}>
          {time ? (end ? `${time}–${end}` : time) : 'Sem horário'}
          {dur && !end ? ` · ${dur}` : ''}
        </span>
        {!overlay && (
          <span className={styles.wkActions} onKeyDown={(e) => e.stopPropagation()}>
            {!compact && onEdit && onRemove && (
              <>
                <button type="button" onClick={() => onEdit(editing ? null : item.id)} aria-label="Horário e duração" title="Horário e duração">
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => onRemove(item)} aria-label="Tirar do calendário" title={isCopy(item) ? 'Tirar do calendário (a cópia vai para a bandeja)' : 'Tirar do calendário (continua no card)'}>
                  <X size={12} />
                </button>
              </>
            )}
            <CopyButtons item={item} />{/* Etapa 4c */}
          </span>
        )}
      </div>
      <span className={styles.wkTitle}>{item.title}</span>
      <small className={styles.wkArea} style={{ color: cat?.color }}>Área {areaNumber(item.category_id)} · {cat?.title}{isCopy(item) && <span className={styles.wkCopyBadge}>cópia</span>}{/* Etapa 4c */}</small>
      {!overlay && <NoteBox item={item} />}{/* Etapa 4b */}
      {!overlay && <RainLine item={item} compact={compact} />}{/* Etapa 4f */}
      {note && <span className={styles.calTimeWarn}>{note}</span>}
      {problem && <span className={styles.calTimeWarn}>{problem}</span>}
      {editing && onSaveTime && limits && <TimeEditor item={item} limits={limits} onSave={onSaveTime} onCancel={() => onEdit?.(null)} />}
    </div>
  );
}

// Etapa 4c: duplicar o cardzinho (ex.: mesmo restaurante em outro dia) e excluir cópias
interface CopyActions {
  duplicate: (item: PackageItem) => Promise<boolean>;
  remove: (item: PackageItem) => Promise<boolean>;
}
const CopyCtx = React.createContext<CopyActions | null>(null);

function CopyButtons({ item }: { item: PackageItem }) {
  const ctx = React.useContext(CopyCtx);
  const [busy, setBusy] = useState(false);
  if (!ctx) return null;
  const run = async (fn: (i: PackageItem) => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    await fn(item);
    setBusy(false);
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={() => run(ctx.duplicate)} aria-label={`Duplicar ${item.title}`} title="Duplicar (a cópia fica só no calendário, não soma no orçamento)">
        <Copy size={12} />
      </button>
      {isCopy(item) && (
        <button type="button" disabled={busy} onClick={() => run(ctx.remove)} aria-label={`Excluir cópia de ${item.title}`} title="Excluir esta cópia (o original continua no card)">
          <Trash2 size={12} />
        </button>
      )}
    </>
  );
}

// Etapa 4f: Plano B para chuva no cardzinho
interface RainActions {
  items: PackageItem[];
  swap: (item: PackageItem) => Promise<boolean>;
  undo: (item: PackageItem) => Promise<boolean>;
}
const RainCtx = React.createContext<RainActions | null>(null);

function RainLine({ item, compact }: { item: PackageItem; compact?: boolean }) {
  const ctx = React.useContext(RainCtx);
  const [busy, setBusy] = useState(false);
  if (!ctx) return null;
  const all = ctx.items;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const run = async (fn: (i: PackageItem) => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    await fn(item);
    setBusy(false);
  };
  const btn = (label: string, title: string, fn: (i: PackageItem) => Promise<boolean>) => (
    <button type="button" className={styles.wkRainBtn} disabled={busy} title={title}
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onKeyDown={stop}
      onClick={(e) => { e.stopPropagation(); run(fn); }}>
      {label}
    </button>
  );

  const replaced = swappedFor(item, all);
  if (replaced) {
    return (
      <span className={styles.wkRain}>
        <CloudRain size={11} /> Plano B no lugar de {replaced.title}
        {!compact && btn('Destrocar', `Volta ${replaced.title} para este lugar`, ctx.undo)}
      </span>
    );
  }
  const plan = rainPlanOf(item);
  const b = plan ? rainItemOf(item, all) : null;
  if (plan && (b || plan.text)) {
    const canSwap = Boolean(b) && !isCopy(item) && !compact && Boolean(item.cal_date);
    return (
      <span className={styles.wkRain}>
        <CloudRain size={11} /> Plano B: {[b?.title, plan.text].filter(Boolean).join(' · ')}
        {canSwap && b && btn('Trocar', `${b.title} entra neste dia e horário; este item volta para a bandeja`, ctx.swap)}
      </span>
    );
  }
  if (compact && isRainReserve(item, all)) {
    return (
      <span className={styles.wkRain}>
        <CloudRain size={11} /> Reserva: Plano B de {rainParentsOf(item, all).map((p) => p.title).join(', ')}
      </span>
    );
  }
  return null;
}

// Etapa 4b: frase curta opcional em cada cardzinho do calendário (dentro dos dias ou na bandeja)
type NoteSaver = (item: PackageItem, text: string) => Promise<boolean>;
const NoteCtx = React.createContext<NoteSaver | null>(null);

function NoteBox({ item }: { item: PackageItem }) {
  const save = React.useContext(NoteCtx);
  const saved = String((item.meta_details as Record<string, unknown> | undefined)?.cal_note ?? '');
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved]);
  if (!save) return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const commit = async () => {
    const t = text.trim();
    if (t === saved) return;
    const ok = await save(item, t);
    if (!ok) setText(saved);
  };
  return (
    <input
      type="text"
      className={styles.wkNote}
      value={text}
      maxLength={80}
      placeholder="frase curta (opcional)"
      aria-label={`Frase curta de ${item.title}`}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(saved); (e.target as HTMLInputElement).blur(); } }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
    />
  );
}

function TimeEditor({ item, limits, onSave, onCancel }: { item: PackageItem; limits: TimeLimits; onSave: (item: PackageItem, time: string, duration: number | null) => Promise<boolean>; onCancel: () => void }) {
  const [time, setTime] = useState(timeLabel(item.cal_time));
  const [duration, setDuration] = useState<string>(item.cal_duration_min ? String(item.cal_duration_min) : '');
  const [busy, setBusy] = useState(false);
  const problem = timeProblemFor(limits, time || null);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className={styles.wkEditor} onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onKeyDown={stop}>
      <label>
        <span>Início</span>
        <input type="time" className="gt-input" value={time} min={limits.min ?? undefined} max={limits.max ?? undefined} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label>
        <span>Duração</span>
        <select className="gt-input" value={duration} onChange={(e) => setDuration(e.target.value)}>
          <option value="">—</option>
          {DURATION_OPTIONS.map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
        </select>
      </label>
      {(limits.min || limits.max) && (
        <span className={problem ? styles.calTimeWarn : styles.calNote}>
          {problem ? `${problem}.` : limits.min ? `Chegada às ${limits.min}.` : `Partida às ${limits.max}.`}
        </span>
      )}
      <div className={styles.calPickerActions}>
        <button
          type="button"
          className="gt-btn gt-btn-dark gt-btn-sm"
          disabled={busy || Boolean(problem)}
          onClick={async () => { setBusy(true); await onSave(item, time, duration ? Number(duration) : null); setBusy(false); }}>
          Salvar
        </button>
        <button type="button" className="gt-btn gt-btn-sm" onClick={onCancel} disabled={busy}>Cancelar</button>
      </div>
    </div>
  );
}
