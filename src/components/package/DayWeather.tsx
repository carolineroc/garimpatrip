'use client';
// Etapa 4g: previsão do tempo no cabeçalho de cada dia da semana do calendário.
import React, { useEffect, useState } from 'react';
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Sun } from 'lucide-react';
import { weatherIcon, weatherLabel, type DayWeather, type DaysWeatherResponse, type WeatherIconName } from '@/lib/weather';
import styles from '@/styles/Package.module.css';

const ICONS: Record<WeatherIconName, React.ComponentType<{ size?: number }>> = {
  sun: Sun,
  'cloud-sun': CloudSun,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};

// Cache no navegador por 1 hora (o servidor também guarda)
const memo = new Map<string, { at: number; data: Record<string, DayWeather> }>();
const TTL_MS = 60 * 60 * 1000;

/** Clima de cada dia da viagem: { 'AAAA-MM-DD': DayWeather }. */
export function useTripWeather(destCity: string | null | undefined, days: string[]): Record<string, DayWeather> {
  const dest = String(destCity ?? '').trim();
  const start = days[0] ?? '';
  const end = days[days.length - 1] ?? '';
  const key = `${dest.toLowerCase()}|${start}|${end}`;
  const [data, setData] = useState<Record<string, DayWeather>>(() => memo.get(key)?.data ?? {});

  useEffect(() => {
    if (dest.length < 2 || !start || !end) {
      setData({});
      return;
    }
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) {
      setData(hit.data);
      return;
    }
    let alive = true;
    const qs = new URLSearchParams({ destination: dest, start, end });
    fetch(`/api/weather/days?${qs.toString()}`)
      .then((r) => (r.ok ? (r.json() as Promise<DaysWeatherResponse>) : null))
      .then((res) => {
        if (!alive || !res) return;
        memo.set(key, { at: Date.now(), data: res.days ?? {} });
        setData(res.days ?? {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key, dest, start, end]);

  return data;
}

export function DayWeatherBadge({ weather }: { weather?: DayWeather }) {
  if (!weather) return null;
  const Icon = ICONS[weatherIcon(weather)];
  const forecast = weather.kind === 'forecast';
  const rainText = weather.rain != null ? `${weather.rain}% de chance de chuva` : '';
  const title = forecast
    ? `Previsão: ${weatherLabel(weather)}, ${weather.tmin}° a ${weather.tmax}°${rainText ? `, ${rainText}` : ''}. Atualiza a cada hora.`
    : `Média histórica dos últimos 10 anos para esta data: ${weather.tmin}° a ${weather.tmax}°${weather.rain != null ? `, choveu em ${weather.rain}% dos anos` : ''}. A previsão real aparece cerca de 16 dias antes.`;
  return (
    <div className={styles.wkWx} title={title} aria-label={title}>
      <Icon size={15} />
      <span className={styles.wkWxTemp}>{weather.tmin}°–{weather.tmax}°</span>
      {weather.rain != null && (
        <span className={styles.wkWxRain}>
          <Droplets size={11} /> {weather.rain}%
        </span>
      )}
      <span className={`${styles.wkWxTag} ${forecast ? styles.wkWxTagForecast : ''}`}>{forecast ? 'Previsão' : 'Média histórica'}</span>
    </div>
  );
}
