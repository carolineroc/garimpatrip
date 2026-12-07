// Etapa 4f: Plano B para chuva.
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
