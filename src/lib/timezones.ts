// R6: fusos horários da origem e do destino (Área 1 do Meu Pacote). Funções puras.

/** Diferença do fuso para o UTC, em minutos, num instante (ex.: São Paulo = -180). */
export function tzOffsetMinutes(tz: string, when: Date = new Date()): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(when);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
    const base = Math.floor(when.getTime() / 1000) * 1000;
    return Math.round((asUtc - base) / 60000);
  } catch {
    return null;
  }
}

/** "UTC−3", "UTC+8", "UTC+5:30" */
export function utcLabel(offsetMin: number): string {
  const sign = offsetMin < 0 ? "−" : "+";
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

/** "11 h", "5 h 30 min", "30 min" */
export function hoursLabel(min: number): string {
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** Frase da diferença: "Bali está 11 h à frente de São Paulo." */
export function differenceSentence(destName: string, originName: string, destOffset: number, originOffset: number): string {
  const diff = destOffset - originOffset;
  if (diff === 0) return `${destName} tem o mesmo horário de ${originName}.`;
  return `${destName} está ${hoursLabel(diff)} ${diff > 0 ? "à frente de" : "atrás de"} ${originName}.`;
}

/** Hora local "HH:MM" e o dia da semana curto, num fuso. */
export function clockIn(tz: string, when: Date = new Date()): { time: string; weekday: string } | null {
  try {
    const time = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(when);
    const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "short" }).format(when).replace(".", "");
    return { time, weekday };
  } catch {
    return null;
  }
}
