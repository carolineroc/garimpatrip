// R7b: subidas e descidas a pé entre as paradas do mapa do dia.
// Regras combinadas:
// - Aparece no mapa do dia (Meu Pacote), entre uma parada e a próxima.
// - Só calcula quando a pessoa clica no botão (não gasta cota sozinho).
// - Só trechos de até 5 km em linha reta e que não sejam travessia por água.
// - Cada trecho calculado fica guardado no Supabase (walking_segments) e vale para todos.
// - O Resumo dos Pacotes mostra só o que já foi calculado (não consulta a OpenRouteService).
// Este arquivo não usa nada do servidor: é usado no navegador, no servidor e nos testes.

/** Distância máxima (em linha reta) para calcular a caminhada. */
export const MAX_WALK_KM = 5;
/** Máximo de trechos por clique (o dia inteiro cabe com folga; a OpenRouteService aceita 40/min). */
export const MAX_SEGMENTS_PER_REQUEST = 12;
/** Depois de quantos dias um trecho guardado é calculado de novo (as ruas do mapa mudam). */
export const WALK_CACHE_DAYS = 180;
/** Janela usada para achar o trecho mais íngreme (o relevo vem em pontos de ~90 m). */
export const GRADE_WINDOW_M = 100;

export type WalkLevel = "plano" | "moderado" | "forte";

export interface WalkPoint {
  lat: number;
  lon: number;
}

export interface WalkSegmentRequest {
  from: WalkPoint;
  to: WalkPoint;
}

export interface WalkResult {
  /** chave do trecho (coordenadas arredondadas) */
  key: string;
  distanceM: number;
  durationMin: number;
  ascentM: number;
  descentM: number;
  /** inclinação do trecho mais íngreme subindo, em % (0 se não sobe) */
  maxUpPct: number;
  /** inclinação do trecho mais íngreme descendo, em % (0 se não desce) */
  maxDownPct: number;
  level: WalkLevel;
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

/** Chave do trecho: coordenadas com 4 casas (cerca de 11 m), na ordem de ida. */
export function segmentKey(from: WalkPoint, to: WalkPoint): string {
  return `${round4(from.lat)},${round4(from.lon)}|${round4(to.lat)},${round4(to.lon)}`;
}

export function okPoint(p: unknown): p is WalkPoint {
  if (!p || typeof p !== "object") return false;
  const { lat, lon } = p as Record<string, unknown>;
  return (
    typeof lat === "number" && typeof lon === "number" &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  );
}

/** Distância em linha reta, em km. */
export function straightKm(a: WalkPoint, b: WalkPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export type SkipReason = "same" | "boat" | "far";

/** Diz se o trecho entra no cálculo; se não entra, devolve o motivo. */
export function skipReason(from: WalkPoint, to: WalkPoint, boat: boolean): SkipReason | null {
  if (segmentKey(from, to) === segmentKey(from, from) || straightKm(from, to) < 0.02) return "same";
  if (boat) return "boat";
  if (straightKm(from, to) > MAX_WALK_KM) return "far";
  return null;
}

/**
 * Trecho mais íngreme subindo e descendo, em %.
 * coords: [lon, lat, altitude] como a OpenRouteService devolve.
 * Compara pontos que estão a pelo menos GRADE_WINDOW_M de distância, para o ruído do relevo não virar ladeira.
 */
export function maxGrades(coords: [number, number, number][], windowM = GRADE_WINDOW_M): { up: number; down: number } {
  if (coords.length < 2) return { up: 0, down: 0 };
  const dist: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    const a = { lat: coords[i - 1][1], lon: coords[i - 1][0] };
    const b = { lat: coords[i][1], lon: coords[i][0] };
    dist.push(dist[i - 1] + straightKm(a, b) * 1000);
  }
  const total = dist[dist.length - 1];
  const win = Math.min(windowM, total);
  if (win <= 0) return { up: 0, down: 0 };
  let up = 0;
  let down = 0;
  let j = 0;
  for (let i = 0; i < coords.length; i++) {
    if (j < i) j = i;
    while (j < coords.length - 1 && dist[j] - dist[i] < win) j++;
    const run = dist[j] - dist[i];
    if (run < win * 0.99) break;
    const pct = ((coords[j][2] - coords[i][2]) / run) * 100;
    if (pct > up) up = pct;
    if (-pct > down) down = -pct;
  }
  return { up: Math.round(up), down: Math.round(down) };
}

/**
 * Nível do trecho:
 * - forte: algum pedaço com 10% ou mais de inclinação, ou 80 m ou mais de subida no total;
 * - moderado: algum pedaço com 5% ou mais, ou 30 m ou mais de subida no total;
 * - plano: o resto.
 */
export function walkLevel(ascentM: number, maxUpPct: number, maxDownPct: number): WalkLevel {
  const steep = Math.max(maxUpPct, maxDownPct);
  if (steep >= 10 || ascentM >= 80) return "forte";
  if (steep >= 5 || ascentM >= 30) return "moderado";
  return "plano";
}

export const LEVEL_COLORS: Record<WalkLevel, { bg: string; text: string; line: string }> = {
  plano: { bg: "#dcfce7", text: "#166534", line: "#16a34a" },
  moderado: { bg: "#fef3c7", text: "#92400e", line: "#d97706" },
  forte: { bg: "#fee2e2", text: "#991b1b", line: "#dc2626" },
};

/** Título curto do trecho, conforme o sentido da inclinação mais forte. */
export function levelLabel(r: Pick<WalkResult, "level" | "maxUpPct" | "maxDownPct">): string {
  if (r.level === "plano") return "Caminho plano";
  const desce = r.maxDownPct > r.maxUpPct;
  if (r.level === "moderado") return desce ? "Descida moderada" : "Subida moderada";
  return desce ? "Descida forte" : "Subida forte";
}

/** Conselho mostrado nos trechos com inclinação forte. */
export const STEEP_ADVICE = "Com malas, crianças pequenas ou pouca disposição, vale ir de transporte.";

const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

/** Texto da etiqueta: "Subida moderada · 12 min a pé · sobe 35 m, desce 10 m". */
export function walkSummary(r: WalkResult): string {
  const parts = [levelLabel(r), `${fmtMin(r.durationMin)} a pé`];
  if (r.ascentM > 0 || r.descentM > 0) parts.push(`sobe ${r.ascentM} m, desce ${r.descentM} m`);
  const steep = Math.max(r.maxUpPct, r.maxDownPct);
  if (steep >= 5) parts.push(`trecho mais inclinado: ${steep}%`);
  return parts.join(" · ");
}

/** Resumo do dia para o Resumo dos Pacotes: "2 planos, 1 subida forte". */
export function daySummary(results: WalkResult[]): string {
  const n = { plano: 0, moderado: 0, forte: 0 };
  results.forEach((r) => (n[r.level] += 1));
  const out: string[] = [];
  if (n.plano) out.push(`${n.plano} ${n.plano === 1 ? "trecho plano" : "trechos planos"}`);
  if (n.moderado) out.push(`${n.moderado} com inclinação moderada`);
  if (n.forte) out.push(`${n.forte} com inclinação forte`);
  return out.join(", ");
}

/** Monta o resultado a partir dos números da OpenRouteService. */
export function buildWalkResult(
  key: string,
  summary: { distance?: number; duration?: number },
  ascent: number | undefined,
  descent: number | undefined,
  coords: [number, number, number][],
): WalkResult {
  const g = maxGrades(coords);
  const ascentM = Math.round(ascent || 0);
  return {
    key,
    distanceM: Math.round(summary.distance || 0),
    durationMin: Math.max(1, Math.round((summary.duration || 0) / 60)),
    ascentM,
    descentM: Math.round(descent || 0),
    maxUpPct: g.up,
    maxDownPct: g.down,
    level: walkLevel(ascentM, g.up, g.down),
  };
}
