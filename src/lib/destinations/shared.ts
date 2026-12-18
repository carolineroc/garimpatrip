// R6: funções puras dos destinos (servidor, navegador e testes).

/** "Bali, Indonésia" -> "Bali"; "Orlando (MCO)" -> "Orlando" */
export function placeNameFromLabel(label: string): string {
  const noParens = (label || "").replace(/\s*\([^)]*\)/g, "").trim();
  return noParens.split(",")[0].trim().slice(0, 100);
}

/** "Ilha Grande, Rio de Janeiro, Brasil" -> "Brasil"; "Bali" -> null */
export function countryFromLabel(label: string): string | null {
  const parts = (label || "").replace(/\s*\([^)]*\)/g, "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1].slice(0, 80) : null;
}

/** Código do país (ID, BR) -> nome em português (Indonésia, Brasil). */
export function countryNamePt(code: string): string | null {
  try {
    const n = new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(code.toUpperCase());
    return n && n.toUpperCase() !== code.toUpperCase() ? n : null;
  } catch {
    return null;
  }
}

/** Distância em km entre dois pontos (fórmula de Haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Tira as marcações HTML do autor da foto (o Commons manda links). */
export function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
