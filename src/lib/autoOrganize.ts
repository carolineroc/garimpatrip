// Etapa 4a: organização automática por proximidade.
// Etapa 4d: também encaixa a Alimentação (almoço, café da tarde e jantar) e as cópias
// (áreas Passeios & Atrações e Alimentação) que estão na bandeja.
// Regras combinadas:
// - Só entram itens das áreas Passeios & Atrações e Alimentação que estão fora do calendário, com endereço.
// - O que já está no calendário fica onde está; os novos ocupam horários e dias livres.
// - A rota de cada dia começa na hospedagem daquela noite (se tiver endereço).
// - Cada item ganha dia, horário sugerido e duração sugerida (dá para arrastar depois).
// - Refeições: almoço (12:00–14:00), café da tarde (15:30–17:30) e jantar (19:00–22:00),
//   no lugar de comer mais perto de onde a pessoa estará naquele horário. Café da manhã é manual.
// - O mesmo item (original e cópias) não entra duas vezes no mesmo dia.
// - Distâncias em linha reta (estimativa). Ilhas e barcos: sem rota por terra.
import type { PackageItem } from "@/types";
import type { TimeLimits } from "@/lib/calendar";
import { originalId } from "@/lib/calendarCopies";
import { isRainReserve, isRainSwappedOut } from "@/lib/rainPlan"; // Etapa 4f

export interface AutoChange {
  id: string;
  cal_date: string;
  cal_order: number;
  cal_time: string;
  cal_duration_min: number;
}

export interface AutoPlan {
  changes: AutoChange[];
  /** itens sem endereço (ficam no card / bandeja) */
  noAddress: PackageItem[];
  /** itens que não couberam nos horários livres (ficam no card / bandeja) */
  noRoom: PackageItem[];
  /** dias que receberam itens */
  daysUsed: string[];
  /** quantos passeios e quantas refeições entraram */
  tours: number;
  meals: number;
}

export const AUTO_CATEGORY_IDS = [3, 6]; // Passeios & Atrações (área 4) e Alimentação (área 7)

const DAY_START = 9 * 60; // 09:00
const DAY_END = 19 * 60; // 19:00 (passeios)
const MEAL_END = 22 * 60; // 22:00 (jantar)
const ARRIVAL_REST = 90; // depois de chegar ao destino
const MEAL_AFTER_ARRIVAL = 60;
const DEPARTURE_GAP = 180; // antes de partir do destino
const DEFAULT_FIXED = 60; // item já agendado sem duração
const NEAR_KM = 15; // passeios do mesmo dia ficam a até 15 km um do outro
const FAR_KM = 60; // refeição sem ponto de referência no dia

export type MealKind = "almoco" | "cafe" | "jantar";
interface MealWindow { kind: MealKind; label: string; from: number; latest: number; dur: number; hold: [number, number] }
export const MEALS: MealWindow[] = [
  { kind: "almoco", label: "Almoço", from: 12 * 60, latest: 13 * 60 + 30, dur: 60, hold: [12 * 60, 13 * 60] },
  { kind: "cafe", label: "Café da tarde", from: 15 * 60 + 30, latest: 16 * 60 + 45, dur: 45, hold: [16 * 60, 16 * 60 + 45] },
  { kind: "jantar", label: "Jantar", from: 19 * 60, latest: 20 * 60 + 30, dur: 90, hold: [19 * 60, 20 * 60 + 30] },
];

const d10 = (v?: string | null) => (v ? String(v).slice(0, 10) : "");
const toMin = (t?: string | null) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
const up15 = (m: number) => Math.ceil(m / 15) * 15;
const hasPoint = (i: PackageItem) => i.latitude != null && i.longitude != null && Boolean(i.address);

interface Pt { lat: number; lon: number }
const pt = (i: PackageItem): Pt => ({ lat: Number(i.latitude), lon: Number(i.longitude) });

export function km(a: Pt, b: Pt): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Tempo de deslocamento estimado (minutos, múltiplo de 15). */
export function travelMin(a: Pt | null, b: Pt): number {
  if (!a) return 0;
  const d = km(a, b) * 1.3; // linha reta -> ruas
  const speed = d <= 15 ? 25 : 60; // cidade x estrada (km/h)
  return up15(10 + (d / speed) * 60);
}

const THEME_PARK = /(disney|magic kingdom|epcot|hollywood studios|animal kingdom|universal|islands of adventure|volcano bay|epic universe|seaworld|sea world|busch gardens|legoland|aquatica|typhoon lagoon|blizzard beach|beto carrero|hopi hari|parque tem[aá]tico|theme park|six flags|port ?aventura|europa.?park|disneyland|thermas dos laranjais|beach park|wet.?n.?wild)/i;

/** Duração sugerida pelo tipo do passeio (minutos, uma das opções do lápis). */
export function suggestDuration(i: PackageItem): number {
  if (i.cal_duration_min) return i.cal_duration_min;
  const t = `${i.title} ${i.notes ?? ""}`;
  if (/(disney springs|citywalk|city walk)/i.test(t)) return 180; // compras e restaurantes, não é parque
  if (THEME_PARK.test(t)) return 480;
  if (/(museu|museum|museo|galeria|gallery|pinacoteca|aqu[aá]rio|aquarium|zool[oó]gico|zoo)/i.test(t)) return 120;
  if (/(trilha|trail|cachoeira|waterfall|praia|beach|playa|ilha|island|passeio de barco|boat|parque|park|jardim|garden|bot[aâ]nico|vin[ií]cola|winery|tour)/i.test(t)) return 180;
  if (/(mirante|viewpoint|igreja|church|catedral|cathedral|bas[ií]lica|monumento|monument|pra[cç]a|square|est[aá]tua|statue|feira|mercado|market|rua |street)/i.test(t)) return 60;
  return 90;
}

const CAFE = /(caff?[eéèê]|kaff?ee|cafeteria|coffee|padaria|bakery|confeitaria|doceria|doces|sorveteria|gelat|ice ?cream|p[aâ]tisserie|patisserie|brunch|tea ?room|casa de ch[aá]|starbucks|churro|donut|crepe|a[cç]a[ií])/i;
const RESTAURANT = /(restaurante|restaurant|ristorante|trattoria|churrascaria|steakhouse|grill|pizzaria|pizza|cantina|bistr[oô]|sushi|lanchonete|burger)/i;
const NIGHT = /(\bbar\b|\bpub\b|boteco|cervejaria|brewery|wine bar|taverna|tavern|izakaya)/i;

/** Em quais refeições o lugar de comer se encaixa (pelo nome e pela observação). */
export function mealKinds(i: PackageItem): MealKind[] {
  const t = `${i.title} ${i.notes ?? ""}`;
  if (CAFE.test(i.title) && !RESTAURANT.test(i.title)) return ["cafe"];
  if (NIGHT.test(t) && !RESTAURANT.test(t)) return ["jantar"];
  if (CAFE.test(t) && !RESTAURANT.test(t)) return ["cafe"];
  return ["almoco", "jantar"];
}

/** Hospedagem da noite do dia (check-in <= dia < check-out); no último dia, a do check-out. */
function hotelFor(items: PackageItem[], date: string): Pt | null {
  const hotels = items.filter((i) => i.category_id === 2 && hasPoint(i));
  const night = hotels.find((h) => d10(h.start_at) && d10(h.end_at) && d10(h.start_at) <= date && date < d10(h.end_at));
  const out = night ?? hotels.find((h) => d10(h.end_at) === date) ?? hotels[0];
  return out ? pt(out) : null;
}

interface Stop { start: number; end: number; p: Pt }

interface DaySlot {
  date: string;
  start: number;
  end: number;
  /** limites para refeições (chegada / partida) */
  mealStart: number;
  mealEnd: number;
  hotel: Pt | null;
  /** intervalos ocupados por itens com horário */
  busy: [number, number][];
  /** reservas de horário para refeições (saem antes de encaixar as refeições) */
  holds: [number, number][];
  /** minutos já usados por itens sem horário */
  untimed: number;
  maxOrder: number;
  /** já tem parque temático (dia cheio) */
  full: boolean;
  /** onde a pessoa estará ao longo do dia */
  stops: Stop[];
  /** itens (original ou cópias) já no dia */
  ids: Set<string>;
  /** refeições já ocupadas no dia */
  meals: Set<MealKind>;
}

const mealOfTime = (m: number): MealKind | null => {
  for (const w of MEALS) if (m >= w.from - 30 && m <= w.latest + 30) return w.kind;
  return null;
};

function buildDays(items: PackageItem[], days: string[], limits: (d: string) => TimeLimits): DaySlot[] {
  return days.map((date) => {
    const lim = limits(date);
    const arr = lim.min ? toMin(lim.min)! : null;
    const dep = lim.max ? toMin(lim.max)! : null;
    const start = Math.max(DAY_START, arr !== null ? up15(arr + ARRIVAL_REST) : DAY_START);
    const end = Math.min(DAY_END, dep !== null ? dep - DEPARTURE_GAP : DAY_END);
    const mealStart = arr !== null ? up15(arr + MEAL_AFTER_ARRIVAL) : 0;
    const mealEnd = Math.min(MEAL_END, dep !== null ? dep - DEPARTURE_GAP : MEAL_END);
    const placed = items.filter((i) => d10(i.cal_date) === date);
    const busy: [number, number][] = [];
    const stops: Stop[] = [];
    const meals = new Set<MealKind>();
    let untimed = 0;
    let full = false;
    placed.forEach((i) => {
      const dur = i.cal_duration_min || (i.category_id === 3 ? suggestDuration(i) : DEFAULT_FIXED);
      const t = toMin(i.cal_time);
      if (t !== null) {
        busy.push([t, t + dur]);
        if (hasPoint(i)) stops.push({ start: t, end: t + dur, p: pt(i) });
      } else untimed += dur;
      if (dur >= 360) full = true;
      if (i.category_id === 6) {
        const k = t !== null ? mealOfTime(t) : null;
        if (k) meals.add(k);
        else meals.add(mealKinds(i)[0] === "cafe" ? "cafe" : meals.has("almoco") ? "jantar" : "almoco");
      }
    });
    busy.sort((a, b) => a[0] - b[0]);
    const maxOrder = placed.reduce((m, i) => Math.max(m, i.cal_order ?? 0), 0);
    return {
      date, start, end, mealStart, mealEnd, hotel: hotelFor(items, date), busy, holds: [], untimed, maxOrder, full,
      stops, ids: new Set(placed.map((i) => originalId(i.id))), meals,
    };
  });
}

/** Primeiro horário >= from em que [t, t+dur] não bate com nada ocupado. */
function firstFree(day: DaySlot, from: number, dur: number, limit = day.end): number | null {
  let t = up15(from);
  for (const [a, b] of day.busy) {
    if (t + dur <= a) break;
    if (t < b) t = up15(b + 15);
  }
  return t + dur <= limit ? t : null;
}

const freeMinutes = (day: DaySlot) =>
  Math.max(0, day.end - day.start - day.untimed - day.busy.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, day.end) - Math.max(a, day.start)), 0));

/** Ordem de visita: sempre o mais próximo do ponto anterior, saindo da hospedagem. */
function routeOrder(list: PackageItem[], start: Pt | null): PackageItem[] {
  const rest = [...list];
  const out: PackageItem[] = [];
  let cur = start ?? (rest.length ? pt(rest[0]) : null);
  while (rest.length) {
    let best = 0;
    rest.forEach((i, n) => { if (cur && km(cur, pt(i)) < km(cur, pt(rest[best]))) best = n; });
    const [next] = rest.splice(best, 1);
    out.push(next);
    cur = pt(next);
  }
  return out;
}

function occupy(day: DaySlot, i: PackageItem, t: number, dur: number): AutoChange {
  day.busy.push([t, t + dur]);
  day.busy.sort((a, b) => a[0] - b[0]);
  day.stops.push({ start: t, end: t + dur, p: pt(i) });
  day.ids.add(originalId(i.id));
  day.maxOrder += 1;
  return { id: i.id, cal_date: day.date, cal_order: day.maxOrder, cal_time: toTime(t), cal_duration_min: dur };
}

/** Tenta encaixar os passeios no dia, na ordem dada. Devolve os que entraram. */
function schedule(day: DaySlot, list: PackageItem[]): AutoChange[] {
  const out: AutoChange[] = [];
  let cursor = day.start;
  let prev: Pt | null = day.hotel;
  for (const i of routeOrder(list, day.hotel)) {
    if (day.ids.has(originalId(i.id))) continue; // mesma atração já está no dia
    const dur = suggestDuration(i);
    const t = firstFree(day, cursor + travelMin(prev, pt(i)), dur);
    if (t === null) continue;
    out.push(occupy(day, i, t, dur));
    cursor = t + dur;
    prev = pt(i);
  }
  return out;
}

/** Onde a pessoa estará perto do horário t: último lugar antes, senão o próximo, senão a hospedagem. */
function whereAt(day: DaySlot, t: number): Pt | null {
  const before = day.stops.filter((s) => s.end <= t + 15).sort((a, b) => b.end - a.end)[0];
  if (before) return before.p;
  const after = day.stops.filter((s) => s.start >= t).sort((a, b) => a.start - b.start)[0];
  return after?.p ?? day.hotel;
}

/** Horário livre para a refeição dentro da faixa (ou null). */
function mealTime(day: DaySlot, w: MealWindow): number | null {
  const from = Math.max(w.from, day.mealStart);
  if (from > w.latest) return null;
  const t = firstFree(day, from, w.dur, day.mealEnd);
  return t !== null && t <= w.latest ? t : null;
}

export function planAutoOrganize(items: PackageItem[], days: string[], limits: (d: string) => TimeLimits): AutoPlan {
  // Etapa 4f: Plano B de reserva e item trocado pelo Plano B ficam de fora
  const pending = items.filter((i) => AUTO_CATEGORY_IDS.includes(i.category_id) && !i.cal_date &&
    !isRainReserve(items.find((o) => o.id === originalId(i.id)) ?? i, items) && !isRainSwappedOut(i, items));
  const noAddress = pending.filter((i) => !hasPoint(i));
  let pool = pending.filter((i) => i.category_id === 3 && hasPoint(i));
  let food = pending.filter((i) => i.category_id === 6 && hasPoint(i));
  const slots = buildDays(items, days, limits).filter((d) => d.end - d.start >= 60 || d.mealEnd - Math.max(d.mealStart, 12 * 60) >= 60);
  const changes: AutoChange[] = [];
  let tours = 0;
  let meals = 0;
  const take = (got: AutoChange[]) => {
    const ids = new Set(got.map((c) => c.id));
    pool = pool.filter((i) => !ids.has(i.id));
    changes.push(...got);
    tours += got.length;
  };

  // 1) Parques temáticos: um por dia livre (sem outro parque), do dia mais vazio para o mais cheio
  const parks = pool.filter((i) => suggestDuration(i) >= 360);
  for (const park of parks) {
    const day = slots
      .filter((d) => !d.full && d.end - d.start >= 60 && freeMinutes(d) >= suggestDuration(park) && !d.ids.has(originalId(park.id)))
      .sort((a, b) => freeMinutes(b) - freeMinutes(a))[0];
    if (!day) continue;
    const got = schedule(day, [park]);
    if (got.length) day.full = true;
    take(got);
  }

  // 1b) Etapa 4d: reserva o almoço (e o café da tarde, se houver cafés) nos dias sem parque,
  // para os passeios não ocuparem esses horários
  const wantCafe = food.some((i) => mealKinds(i).includes("cafe"));
  slots.forEach((d) => {
    if (d.full) return;
    MEALS.filter((w) => w.kind === "almoco" || (w.kind === "cafe" && wantCafe)).forEach((w) => {
      if (d.meals.has(w.kind) || w.hold[0] < d.start || w.hold[1] > d.end) return;
      const hold: [number, number] = [w.hold[0], w.hold[1]];
      d.holds.push(hold);
      d.busy.push(hold);
    });
    d.busy.sort((a, b) => a[0] - b[0]);
  });

  // 2) Demais passeios: grupos por proximidade (até 15 km), um grupo por dia, espalhando pelos dias livres
  const open = () => slots.filter((d) => !d.full && d.end - d.start >= 60 && freeMinutes(d) >= 60);
  let guard = 0;
  while (pool.length && open().length && guard++ < 200) {
    const targets = open().sort((a, b) => freeMinutes(b) - freeMinutes(a) || a.date.localeCompare(b.date));
    let placedThisRound = 0;
    for (const day of targets) {
      const usable = pool.filter((i) => !day.ids.has(originalId(i.id)));
      if (!usable.length) continue;
      const center = day.hotel ?? pt(usable[0]);
      // semente: o passeio mais distante da hospedagem; depois os mais próximos dele
      const seed = [...usable].sort((a, b) => km(center, pt(b)) - km(center, pt(a)))[0];
      const group = usable
        .filter((i) => i === seed || km(pt(seed), pt(i)) <= NEAR_KM)
        .sort((a, b) => km(pt(seed), pt(a)) - km(pt(seed), pt(b)));
      // Etapa 4d: passeios perto um do outro ficam juntos no mesmo dia (o que não couber vai para outro dia)
      const got = schedule(day, group);
      placedThisRound += got.length;
      take(got);
    }
    if (placedThisRound === 0) break;
  }

  // 3) Etapa 4d: refeições. Tira as reservas e encaixa cada lugar de comer na refeição
  // e no dia em que ele fica mais perto de onde a pessoa estará naquele horário.
  slots.forEach((d) => {
    d.busy = d.busy.filter((b) => !d.holds.includes(b));
    d.holds = [];
  });
  guard = 0;
  while (food.length && guard++ < 500) {
    let best: { item: PackageItem; day: DaySlot; w: MealWindow; t: number; dist: number } | null = null;
    for (const item of food) {
      const kinds = mealKinds(item);
      for (const day of slots) {
        if (day.ids.has(originalId(item.id))) continue; // o mesmo restaurante não repete no dia
        for (const w of MEALS) {
          if (!kinds.includes(w.kind) || day.meals.has(w.kind)) continue;
          const t = mealTime(day, w);
          if (t === null) continue;
          const ref = whereAt(day, t);
          const dist = ref ? km(ref, pt(item)) : FAR_KM;
          // desempate: dias mais vazios de refeições primeiro, depois a data
          const score = dist + day.meals.size * 0.5 + (w.kind === "jantar" ? 0.2 : 0);
          if (!best || score < best.dist) best = { item, day, w, t, dist: score };
        }
      }
    }
    if (!best) break;
    changes.push(occupy(best.day, best.item, best.t, best.w.dur));
    best.day.meals.add(best.w.kind);
    meals += 1;
    const placedId = best.item.id;
    food = food.filter((i) => i.id !== placedId);
  }

  const daysUsed = Array.from(new Set(changes.map((c) => c.cal_date))).sort();
  return { changes, noAddress, noRoom: [...pool, ...food], daysUsed, tours, meals };
}
