'use client';
// R6: banner do topo do Meu Pacote: foto do destino (Wikimedia, com crédito), título e o clima num cartão de vidro.
import { MONTH_NAMES, climateEmoji, weatherEmoji, type WeatherResult } from '@/lib/weather';
import { MET_NORWAY_CREDIT_URL, NASA_POWER_CREDIT_URL, WIKIMEDIA_COMMONS_URL } from '@/lib/thirdPartyUrls/externalUrls';
import { dayLabel } from '@/lib/calendar';
import type { Destination } from '@/types';
import styles from '@/styles/Package.module.css';

export function DestinationBanner({
  name,
  destination,
  weather,
  loading,
}: {
  name: string;
  destination: Destination | null;
  weather: WeatherResult | null;
  loading: boolean;
}) {
  // R6b: o banner é o topo da página: foto do destino com "Meu Pacote: Cidade" dentro e o clima em vidro à direita
  const photo = destination?.photo_url;
  const place = destination ? [destination.name, destination.country].filter(Boolean).join(', ') : name;
  return (
    <section className={`${styles.banner} ${photo ? styles.bannerWithPhoto : ''}`} aria-label={`Destino: ${place}`}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.bannerPhoto} src={photo} alt={`Foto de ${destination?.name}`} loading="eager" />
      )}
      <div className={styles.bannerShade} />
      <div className={styles.bannerContent}>
        <div className={styles.bannerPlace}>
          <span className={styles.bannerBadge}>Pacote Oficial</span>
          <h1 className={styles.bannerTitle}>Meu Pacote: {name}</h1>
          <p className={styles.bannerSubtitle}>
            {destination?.country ? `${destination.country} · ` : ''}
            Tudo que foi decidido para a viagem, organizado nas 11 áreas, com custos, status de reserva e roteiro diário.
          </p>
        </div>
        <WeatherGlass weather={weather} loading={loading && !destination} />
      </div>
      {photo && destination?.photo_credit && (
        <a
          className={styles.bannerCredit}
          href={destination.photo_page_url || WIKIMEDIA_COMMONS_URL}
          target="_blank"
          rel="noopener noreferrer">
          Foto: {destination.photo_credit} · Wikimedia Commons
        </a>
      )}
    </section>
  );
}

function WeatherGlass({ weather, loading }: { weather: WeatherResult | null; loading: boolean }) {
  if (!weather) {
    return loading ? <div className={styles.weatherGlass}><span className={styles.weatherSource}>Carregando o clima…</span></div> : null;
  }
  if (weather.mode === 'forecast') {
    return (
      <div className={styles.weatherGlass}>
        <span className={styles.weatherTitle}>Previsão do tempo</span>
        <div className={styles.weatherDays}>
          {weather.days.slice(0, 5).map((d) => (
            <div key={d.date} className={styles.weatherDay} title={d.rain > 0 ? `Chuva: ${d.rain} mm` : 'Sem chuva prevista'}>
              <span>{dayLabel(d.date)}</span>
              <span className={styles.weatherIcon}>{weatherEmoji(d.symbol)}</span>
              <span>
                <b>{d.tmax ?? '–'}°</b> {d.tmin ?? '–'}°
              </span>
            </div>
          ))}
        </div>
        <a className={styles.weatherSource} href={MET_NORWAY_CREDIT_URL} target="_blank" rel="noopener noreferrer">
          Previsão: MET Norway
        </a>
      </div>
    );
  }
  return (
    <div className={styles.weatherGlass}>
      <span className={styles.weatherTitle}>Clima médio na época</span>
      <div className={styles.weatherDays}>
        {weather.months.map((m) => (
          <div key={m.month} className={styles.weatherDay} title={m.rainPerDay != null ? `Chuva média: ${m.rainPerDay} mm por dia` : undefined}>
            <span>{MONTH_NAMES[m.month - 1]}</span>
            <span className={styles.weatherIcon}>{climateEmoji(m.rainPerDay)}</span>
            <span>
              <b>{m.tmax ?? '–'}°</b> {m.tmin ?? '–'}°
            </span>
          </div>
        ))}
      </div>
      <a className={styles.weatherSource} href={NASA_POWER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
        Média {weather.period}: NASA POWER · a previsão aparece 9 dias antes
      </a>
    </div>
  );
}
