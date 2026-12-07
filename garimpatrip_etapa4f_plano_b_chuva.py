# GarimpaTrip etapa 4f: Plano B para chuva (somente Passeios & Atrações)
# Python 3.9+. Rodar na pasta do projeto (garimpatrip-nextjs), depois da etapa 4e.
# Sem SQL. Pode rodar mais de uma vez.
import os, sys, shutil

NEW_FILES = {
    "src/lib/rainPlan.ts": r'''// Etapa 4f: Plano B para chuva.
// Em Passeios & Atrações (área 4), cada item pode ter um Plano B: uma frase curta (o mais comum)
// e/ou outro item do mesmo card. Fica em meta_details.rain_b = { id, text }.
// - Orçamento não muda: conta tudo que tem preço e está marcado no checkbox, no calendário ou não.
// - Item usado só como Plano B (ninguém o colocou no calendário) é "reserva": fica fora da
//   organização automática (para não ser agendado junto com o Plano A).
// - "Trocar pelo Plano B" no calendário: o Plano B assume o dia e o horário do item original,
//   que volta para a bandeja (sem ser apagado). Marcas: rain_swap_of (no Plano B) e rain_out (no original).
import type { PackageItem } from "@/types";
import { isCopy, originalId } from "@/lib/calendarCopies";

export const RAIN_CATEGORY_IDS = [3]; // somente Passeios & Atrações (área 4)
export const RAIN_TEXT_MAX = 80;

export interface RainPlan {
  id: string | null;
  text: string | null;
}

const meta = (i: Pick<PackageItem, "meta_details">) => (i.meta_details ?? {}) as Record<string, unknown>;
const onCalendar = (i: PackageItem) => Boolean(i.cal_date);

export function rainPlanOf(i: Pick<PackageItem, "meta_details">): RainPlan | null {
  const raw = meta(i).rain_b;
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" && r.id ? r.id : null;
  const text = typeof r.text === "string" && r.text.trim() ? r.text.trim().slice(0, RAIN_TEXT_MAX) : null;
  return id || text ? { id, text } : null;
}

/** meta_details com o novo Plano B (ou sem ele). */
export function metaWithRainPlan(i: Pick<PackageItem, "meta_details">, plan: RainPlan | null): Record<string, unknown> {
  const m = { ...meta(i) };
  const id = plan?.id || null;
  const text = plan?.text?.trim().slice(0, RAIN_TEXT_MAX) || null;
  if (id || text) m.rain_b = { id, text };
  else delete m.rain_b;
  return m;
}

/** Item do Plano B (se ainda existir no pacote). */
export function rainItemOf(i: PackageItem, items: PackageItem[]): PackageItem | null {
  const id = rainPlanOf(i)?.id;
  if (!id) return null;
  return items.find((o) => o.id === id && !isCopy(o) && o.id !== originalId(i.id)) ?? null;
}

/** Itens que têm este item como Plano B. */
export function rainParentsOf(i: PackageItem, items: PackageItem[]): PackageItem[] {
  const id = originalId(i.id);
  return items.filter((o) => !isCopy(o) && o.id !== id && rainPlanOf(o)?.id === id);
}

/** Reserva: é Plano B de alguém e não está no calendário (nem tem cópias no calendário). */
export function isRainReserve(i: PackageItem, items: PackageItem[]): boolean {
  if (isCopy(i) || onCalendar(i)) return false;
  const copies = meta(i).cal_copies;
  if (Array.isArray(copies) && copies.some((c) => c && typeof c === "object" && (c as Record<string, unknown>).date)) return false;
  return rainParentsOf(i, items).length > 0;
}

/** O item saiu do calendário porque foi trocado pelo Plano B (e o Plano B continua lá). */
export function isRainSwappedOut(i: PackageItem, items: PackageItem[]): boolean {
  if (isCopy(i) || onCalendar(i)) return false;
  const bId = meta(i).rain_out;
  if (typeof bId !== "string") return false;
  const b = items.find((o) => o.id === bId && !isCopy(o));
  return Boolean(b && onCalendar(b) && meta(b).rain_swap_of === i.id);
}

/** O item está no calendário no lugar de outro (foi trocado pelo Plano B). */
export function swappedFor(i: PackageItem, items: PackageItem[]): PackageItem | null {
  if (isCopy(i)) return null;
  const id = meta(i).rain_swap_of;
  if (typeof id !== "string" || !onCalendar(i)) return null;
  return items.find((o) => o.id === id && !isCopy(o) && !o.cal_date) ?? null;
}

export interface RowPatch {
  id: string;
  patch: Partial<PackageItem>;
}

/** Troca: o Plano B entra no lugar do item; o item volta para a bandeja. */
export function swapPatches(main: PackageItem, b: PackageItem): RowPatch[] {
  const bMeta = { ...meta(b), rain_swap_of: main.id };
  const mMeta = { ...meta(main), rain_out: b.id };
  return [
    {
      id: b.id,
      patch: {
        cal_date: main.cal_date ?? null,
        cal_time: main.cal_time ?? null,
        cal_duration_min: main.cal_duration_min ?? b.cal_duration_min ?? null,
        cal_order: main.cal_order ?? null,
        meta_details: bMeta,
      },
    },
    { id: main.id, patch: { cal_date: null, cal_time: null, cal_order: null, meta_details: mMeta } },
  ];
}

/** Destrocar: o item original volta para o lugar onde o Plano B está agora. */
export function undoPatches(b: PackageItem, main: PackageItem): RowPatch[] {
  const bMeta = { ...meta(b) };
  delete bMeta.rain_swap_of;
  const mMeta = { ...meta(main) };
  delete mMeta.rain_out;
  return [
    {
      id: main.id,
      patch: {
        cal_date: b.cal_date ?? null,
        cal_time: b.cal_time ?? null,
        cal_duration_min: b.cal_duration_min ?? main.cal_duration_min ?? null,
        cal_order: b.cal_order ?? null,
        meta_details: mMeta,
      },
    },
    { id: b.id, patch: { cal_date: null, cal_time: null, cal_order: null, meta_details: bMeta } },
  ];
}
''',
    "src/components/package/RainPlanField.tsx": r''''use client';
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
''',
}

PC = "src/components/package/PackageClient.tsx"
ROW = "src/components/package/PackageItemRow.tsx"
WK = "src/components/package/WeekCalendar.tsx"
AO = "src/lib/autoOrganize.ts"
CSS = "src/styles/Package.module.css"

PATCHES = [
  # ---------- autoOrganize.ts ----------
  (AO, 'import { originalId } from "@/lib/calendarCopies";\n',
       'import { originalId } from "@/lib/calendarCopies";\nimport { isRainReserve, isRainSwappedOut } from "@/lib/rainPlan"; // Etapa 4f\n', "Etapa 4f"),
  (AO, "  const pending = items.filter((i) => AUTO_CATEGORY_IDS.includes(i.category_id) && !i.cal_date);\n",
       "  // Etapa 4f: Plano B de reserva e item trocado pelo Plano B ficam de fora\n  const pending = items.filter((i) => AUTO_CATEGORY_IDS.includes(i.category_id) && !i.cal_date &&\n    !isRainReserve(items.find((o) => o.id === originalId(i.id)) ?? i, items) && !isRainSwappedOut(i, items));\n", "Plano B de reserva e item trocado"),
  # ---------- PackageItemRow.tsx ----------
  (ROW, "import { CalendarControl, type CalendarActions } from '@/components/package/CalendarControl'; // Etapa 2d\n",
        "import { CalendarControl, type CalendarActions } from '@/components/package/CalendarControl'; // Etapa 2d\nimport { RainPlanField } from '@/components/package/RainPlanField'; // Etapa 4f\nimport { RAIN_CATEGORY_IDS } from '@/lib/rainPlan'; // Etapa 4f\n", "Etapa 4f"),
  (ROW, "  money?: MoneyContext;\n}", "  money?: MoneyContext;\n  /** Etapa 4f: itens do mesmo card (para escolher o Plano B) */\n  siblings?: PackageItem[];\n}", "siblings?: PackageItem[];"),
  (ROW, "export function PackageItemRow({ item, onUpdate, onDelete, calendar, money = BRL_ONLY }: Props) {",
        "export function PackageItemRow({ item, onUpdate, onDelete, calendar, money = BRL_ONLY, siblings }: Props) {", "money = BRL_ONLY, siblings }"),
  (ROW, "      {hasDetails(item.category_id) && calendar && <CalendarControl item={item} calendar={calendar} />}\n",
        "      {hasDetails(item.category_id) && calendar && <CalendarControl item={item} calendar={calendar} />}\n      {RAIN_CATEGORY_IDS.includes(item.category_id) && siblings && <RainPlanField item={item} siblings={siblings} onUpdate={onUpdate} />}{/* Etapa 4f */}\n", "<RainPlanField "),
  # ---------- PackageClient.tsx ----------
  (PC, 'import { DayRouteMap } from "@/components/package/DayRouteMap"; // Etapa 4e\n',
       'import { DayRouteMap } from "@/components/package/DayRouteMap"; // Etapa 4e\nimport { rainItemOf, swapPatches, swappedFor, undoPatches, type RowPatch } from "@/lib/rainPlan"; // Etapa 4f\n', "Etapa 4f"),
  (PC, "                              money={money} /* Etapa 3d */\n                            />\n",
       "                              money={money} /* Etapa 3d */\n                              siblings={areaItems} /* Etapa 4f */\n                            />\n", "siblings={areaItems}"),
  (PC, "onDuplicate={duplicateOnCalendar} onDeleteCopy={deleteCalendarCopy} />}",
       "onDuplicate={duplicateOnCalendar} onDeleteCopy={deleteCalendarCopy} onRainSwap={swapRainPlan} onRainUndo={undoRainSwap} />}", "onRainSwap={swapRainPlan}"),
  (PC, "  // Etapa 4b/4c: frase curta do cardzinho (original ou cópia)\n",
       """  // Etapa 4f: Plano B para chuva (trocar / destrocar no calendário)
  const writeRows = async (rows: RowPatch[]): Promise<boolean> => {
    if (!supabase) return false;
    const before = items;
    const map = new Map(rows.map((r) => [r.id, r.patch]));
    setItems((prev) => prev.map((i) => (map.has(i.id) ? { ...i, ...map.get(i.id) } : i)));
    const results = await Promise.all(rows.map((r) => supabase.from("package_items").update(r.patch).eq("id", r.id)));
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      setItems(before);
      toast.error("Não foi possível trocar pelo Plano B.", { description: failed.error.message, duration: 8000 });
      load();
      return false;
    }
    return true;
  };

  const swapRainPlan = async (item: PackageItem): Promise<boolean> => {
    const main = items.find((i) => i.id === item.id);
    const b = main ? rainItemOf(main, items) : null;
    if (!main || !b || !main.cal_date) return false;
    const ok = await writeRows(swapPatches(main, b));
    if (ok) {
      toast.success("Plano B no calendário.", {
        duration: 8000,
        description: `${b.title.slice(0, 60)} entrou no lugar de ${main.title.slice(0, 60)}, que voltou para a bandeja (continua no card).`,
      });
    }
    return ok;
  };

  const undoRainSwap = async (item: PackageItem): Promise<boolean> => {
    const b = items.find((i) => i.id === item.id);
    const main = b ? swappedFor(b, items) : null;
    if (!b || !main) return false;
    const ok = await writeRows(undoPatches(b, main));
    if (ok) {
      toast.info("Plano A de volta.", {
        description: `${main.title.slice(0, 60)} voltou ao calendário; ${b.title.slice(0, 60)} foi para a bandeja.`,
      });
    }
    return ok;
  };

  // Etapa 4b/4c: frase curta do cardzinho (original ou cópia)
""", "const swapRainPlan = async"),
  # ---------- WeekCalendar.tsx ----------
  (WK, "import { ChevronLeft, ChevronRight, Copy, GripVertical, Inbox, Pencil, Trash2, X } from 'lucide-react';\n",
       "import { ChevronLeft, ChevronRight, CloudRain, Copy, GripVertical, Inbox, Pencil, Trash2, X } from 'lucide-react';\nimport { isRainReserve, rainItemOf, rainParentsOf, rainPlanOf, swappedFor } from '@/lib/rainPlan'; // Etapa 4f\n", "Etapa 4f"),
  (WK, "  onDeleteCopy?: (item: PackageItem) => Promise<boolean>;\n}",
       "  onDeleteCopy?: (item: PackageItem) => Promise<boolean>;\n  /** Etapa 4f: trocar pelo Plano B / destrocar */\n  onRainSwap?: (item: PackageItem) => Promise<boolean>;\n  onRainUndo?: (item: PackageItem) => Promise<boolean>;\n}", "onRainSwap?:"),
  (WK, "export function WeekCalendar({ days, items, limits, onArrange, onNote, onDuplicate, onDeleteCopy }: Props) {",
       "export function WeekCalendar({ days, items, limits, onArrange, onNote, onDuplicate, onDeleteCopy, onRainSwap, onRainUndo }: Props) {", "onRainSwap, onRainUndo }"),
  (WK, "    <CopyCtx.Provider value={onDuplicate && onDeleteCopy ? { duplicate: onDuplicate, remove: onDeleteCopy } : null}>{/* Etapa 4c */}\n",
       "    <CopyCtx.Provider value={onDuplicate && onDeleteCopy ? { duplicate: onDuplicate, remove: onDeleteCopy } : null}>{/* Etapa 4c */}\n    <RainCtx.Provider value={onRainSwap && onRainUndo ? { items, swap: onRainSwap, undo: onRainUndo } : null}>{/* Etapa 4f */}\n", "<RainCtx.Provider"),
  (WK, "    </CopyCtx.Provider>\n", "    </RainCtx.Provider>\n    </CopyCtx.Provider>\n", "</RainCtx.Provider>"),
  (WK, "      {!overlay && <NoteBox item={item} />}{/* Etapa 4b */}\n",
       "      {!overlay && <NoteBox item={item} />}{/* Etapa 4b */}\n      {!overlay && <RainLine item={item} compact={compact} />}{/* Etapa 4f */}\n", "<RainLine "),
  (WK, "// Etapa 4b: frase curta opcional em cada cardzinho",
       """// Etapa 4f: Plano B para chuva no cardzinho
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

// Etapa 4b: frase curta opcional em cada cardzinho""", "const RainCtx = React.createContext"),
]

CSS_BLOCK = """
/* Etapa 4f: Plano B para chuva */
.rainBox { display: flex; flex-direction: column; gap: 0.35rem; margin-top: 0.35rem; }
.rainBox .moreToggle { display: inline-flex; align-items: center; gap: 0.3rem; }
.rainFields { display: grid; gap: 0.4rem; padding: 0.5rem; border: 1px dashed #93c5fd; border-radius: 0.5rem; background: #f0f7ff; }
.rainFields .linkButton { justify-self: start; }
.rainReserve { display: inline-flex; align-items: center; gap: 0.3rem; margin: 0; font-size: 0.78rem; color: #1d4ed8; }
.wkRain { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; margin-top: 0.25rem; font-size: 0.72rem; color: #1d4ed8; line-height: 1.3; }
.wkRainBtn { margin-left: auto; padding: 0.1rem 0.45rem; border: 1px solid #93c5fd; border-radius: 999px; background: #fff; color: #1d4ed8; font-size: 0.7rem; font-weight: 600; cursor: pointer; }
.wkRainBtn:hover { background: #dbeafe; }
.wkRainBtn:disabled { opacity: 0.5; cursor: default; }
"""

TAG = "bak_etapa4f"

def main():
    files = sorted(set(p for p, _, _, _ in PATCHES) | {CSS})
    for p in files:
        if not os.path.isfile(p):
            print("ERRO: não achei " + p + ". Rode o script dentro da pasta garimpatrip-nextjs, depois da etapa 4e.")
            sys.exit(1)
    texts = {p: open(p, encoding="utf-8").read() for p in files}
    new = dict(texts)
    for path, old, rep, done in PATCHES:
        t = new[path]
        if done in t:
            continue  # já aplicado antes
        if old not in t:
            print("ERRO: trecho esperado não encontrado em " + path + ". Nada foi alterado.")
            print("Trecho: " + old.strip()[:140])
            sys.exit(1)
        new[path] = t.replace(old, rep, 1)
    if "Etapa 4f: Plano B para chuva" not in new[CSS]:
        new[CSS] = new[CSS].rstrip("\n") + "\n" + CSS_BLOCK

    log = []
    for p, code in NEW_FILES.items():
        if os.path.isfile(p):
            if open(p, encoding="utf-8").read() == code:
                log.append(("SEM MUDANÇA", p)); continue
            if not os.path.exists(p + "." + TAG):
                shutil.copy2(p, p + "." + TAG)
            tag = "ALTERADO"
        else:
            tag = "CRIADO"
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(code)
        log.append((tag, p))
    for p in files:
        if new[p] == texts[p]:
            log.append(("SEM MUDANÇA", p)); continue
        if not os.path.exists(p + "." + TAG):
            shutil.copy2(p, p + "." + TAG)
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(new[p])
        log.append(("ALTERADO", p))

    print("-" * 60)
    print("GarimpaTrip etapa 4f: Plano B para chuva")
    print("-" * 60)
    for tag, p in log:
        print("  %-16s %s" % (tag, p))
    print("-" * 60)
    print("SQL: nenhum.  Backups: *.bak_etapa4f")
    print("Próximo passo: npx tsc --noEmit  e depois  npm run dev")

if __name__ == "__main__":
    main()
