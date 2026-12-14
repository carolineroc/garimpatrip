// Etapa 4g: previsão do tempo por dia no calendário (tipos e ícones, usado no cliente e no servidor).
// - Até ~16 dias à frente: previsão real do Open-Meteo ("Previsão").
// - Mais longe (ou no passado): média dos últimos 10 anos para a mesma data ("Média histórica").
export type DayWeatherKind = "forecast" | "historical";

export interface DayWeather {
  kind: DayWeatherKind;
  tmax: number; // °C
  tmin: number; // °C
  rain: number | null; // chance de chuva em % (na média histórica: % dos anos com chuva nesse dia)
  code: number | null; // código WMO (só na previsão)
}

export interface DaysWeatherResponse {
  place: string;
  days: Record<string, DayWeather>;
}

export type WeatherIconName = "sun" | "cloud-sun" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "storm";

export function weatherIcon(w: DayWeather): WeatherIconName {
  if (w.kind === "historical" || w.code == null) {
    const r = w.rain ?? 0;
    if (w.tmax <= 1 && r >= 40) return "snow";
    if (r >= 50) return "rain";
    if (r >= 25) return "cloud-sun";
    return "sun";
  }
  const c = w.code;
  if (c <= 1) return "sun";
  if (c === 2) return "cloud-sun";
  if (c === 3) return "cloud";
  if (c === 45 || c === 48) return "fog";
  if (c >= 51 && c <= 57) return "drizzle";
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "rain";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "snow";
  if (c >= 95) return "storm";
  return "cloud";
}

const LABELS: Record<WeatherIconName, string> = {
  sun: "Sol",
  "cloud-sun": "Sol entre nuvens",
  cloud: "Nublado",
  fog: "Neblina",
  drizzle: "Garoa",
  rain: "Chuva",
  snow: "Neve",
  storm: "Tempestade",
};

export function weatherLabel(w: DayWeather): string {
  return LABELS[weatherIcon(w)];
}
