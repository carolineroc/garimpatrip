'use client';
// R6e: Resumo do Pacote. Mostra, só para ler, o pacote que está aberto no Meu Pacote (editando),
// com o layout da antiga vitrine: destino e datas, clima, as 11 áreas, orçamento e o roteiro dia a dia.
// Nada se edita aqui; para mudar, o botão leva ao Meu Pacote (editando).
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Calendar, Plane, Hotel, Ticket, MapPin, ShieldCheck, Utensils, Coins, BookOpen, PiggyBank, CheckSquare,
  CloudSun, Info, Pencil, Eye, Compass, TrendingDown, Users, Sparkles, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTrips } from '@/hooks/useTrips';
import { useDestination } from '@/hooks/useDestination';
import { TripPicker } from '@/components/TripPicker';
import { LoginRequired } from '@/components/LoginRequired';
import { withFreshSession } from '@/lib/supabase/session';
import { buildAreaSummaries, buildDayPlans, tripLength } from '@/lib/summary';
import { isDomesticTrip } from '@/lib/tripScope';
import { tripCountdown } from '@/lib/tripDates';
import { formatDate } from '@/lib/format';
import { MONTH_NAMES, climateEmoji, weatherEmoji, type WeatherResult } from '@/lib/weather';
import { MET_NORWAY_CREDIT_URL, NASA_POWER_CREDIT_URL } from '@/lib/thirdPartyUrls/externalUrls';
import { dayLabel } from '@/lib/calendar';
import { withCalendarCopies } from '@/lib/calendarCopies';
import { dayStops, daySegments, fetchWalks } from '@/components/package/DayRouteMap'; // R7b
import { MAX_SEGMENTS_PER_REQUEST, daySummary, type WalkResult } from '@/lib/walking';
import type { Destination, PackageItem, Trip, TripStatus } from '@/types';
import styles from '@/styles/Vitrine.module.css';

// ícone de cada área (pelo category_id gravado no banco)
const AREA_ICONS: Record<number, LucideIcon> = {
  8: Calendar, 1: Plane, 2: Hotel, 3: Ticket, 4: MapPin, 5: ShieldCheck, 6: Utensils, 7: Coins,
  11: BookOpen, 9: PiggyBank, 10: CheckSquare,
};

const STATUS_LABEL: Record<TripStatus, string> = {
  planejamento: 'Em planejamento',
  reservado: 'Reservado',
  concluido: 'Concluído',
  arquivado: 'Arquivado',
};

export function SummaryClient() {
  const { supabase, user, loading: authLoading, configured, signIn } = useAuth();
  const { trips, samples, selectedTrip, selectedId, setSelectedId, loading: tripsLoading, isSampleView } =
    useTrips(supabase, user, undefined, { includeSamples: true });
  const { destination, weather, loading: destLoading } = useDestination(supabase, selectedTrip);
  const [items, setItems] = useState<PackageItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    if (!supabase || !selectedId) {
      setItems([]);
      return;
    }
    setItemsLoading(true);
    withFreshSession(supabase, () =>
      supabase.from('package_items').select('*').eq('trip_id', selectedId).order('created_at'),
    ).then((res) => {
      if (off) return;
      setItemsLoading(false);
      if (res.error) {
        setError(res.error.message);
        return;
      }
      setError(null);
      setItems((res.data ?? []) as PackageItem[]);
    });
    return () => {
      off = true;
    };
  }, [supabase, selectedId]);

  const sample = isSampleView || !user;
  const title = sample ? 'Resumos dos Pacotes (exemplo)' : 'Resumos dos Pacotes';

  if (!authLoading && !tripsLoading && !selectedTrip) {
    return (
      <main className={styles.wrapper}>
        <h1 className={styles.pageTitle}>{title}</h1>
        {user ? (
          <div className="gt-notice">
            Você ainda não tem roteiros. <Link href="/trips">Crie o primeiro em Meus Roteiros</Link> e o resumo aparece aqui.
          </div>
        ) : (
          <LoginRequired configured={configured} onLogin={signIn} message="Entre com sua conta Google para ver o resumo dos seus roteiros." />
        )}
      </main>
    );
  }

  if (!selectedTrip) {
    return (
      <main className={styles.wrapper}>
        <h1 className={styles.pageTitle}>{title}</h1>
        <p className="gt-muted">Carregando o pacote…</p>
      </main>
    );
  }

  return (
    <SummaryView
      trip={selectedTrip}
      items={items}
      itemsLoading={itemsLoading}
      error={error}
      sample={sample}
      title={title}
      destination={destination}
      weather={weather}
      weatherLoading={destLoading}
      picker={<TripPicker trips={trips} samples={samples} selectedId={selectedId} onChange={setSelectedId} loading={tripsLoading} />}
    />
  );
}

/** A tela do resumo (só mostra; os dados chegam prontos). */
export function SummaryView({
  trip: selectedTrip, items, itemsLoading, error, sample, title, destination, weather, weatherLoading: destLoading, picker,
}: {
  trip: Trip;
  items: PackageItem[];
  itemsLoading: boolean;
  error: string | null;
  sample: boolean;
  title: string;
  destination: Destination | null;
  weather: WeatherResult | null;
  weatherLoading: boolean;
  picker: React.ReactNode;
}) {
  const domestic = isDomesticTrip(selectedTrip);
  const length = tripLength(selectedTrip);
  const countdown = tripCountdown(selectedTrip.start_date, selectedTrip.end_date);
  const areas = buildAreaSummaries(items, selectedTrip);
  const plans = buildDayPlans(items, selectedTrip);
  const walksByDay = useDayWalks(items, plans.map((p) => p.date)); // R7b
  const place = [destination?.name ?? selectedTrip.destination_city, destination?.country].filter(Boolean).join(', ');
  const editHref = sample ? '/package?exemplo=1' : '/package';

  return (
    <main className={styles.wrapper}>
      {/* SELETOR: o mesmo pacote aberto no Meu Pacote (editando) */}
      <section className={styles.selectorSection}>
        <span className={styles.selectorLabel}>{title}</span>
        {picker}
      </section>

      {/* CABEÇALHO DO DESTINO */}
      <section className={styles.destinationHero}>
        <div className={styles.destInfo}>
          <span className={styles.destBadge}>
            {domestic ? 'Viagem Nacional' : 'Viagem Internacional'} • {STATUS_LABEL[selectedTrip.status] ?? selectedTrip.status}
            {sample ? ' • Exemplo' : ''}
          </span>
          <h1 className={styles.destTitle}>{place}</h1>
          <p className={styles.destSummary}>
            {selectedTrip.title} · saindo de {selectedTrip.origin_city}
          </p>
          <div className={styles.datesBox}>
            <Calendar size={18} />
            <span>
              {selectedTrip.start_date ? (
                <>
                  <strong>
                    {formatDate(selectedTrip.start_date)} a {formatDate(selectedTrip.end_date)}
                  </strong>
                  {length ? ` (${length.days} dias / ${length.nights} noites)` : ''}
                  {countdown ? ` · ${countdown}` : ''}
                </>
              ) : (
                'Datas ainda não definidas'
              )}
            </span>
          </div>
          <div className={styles.datesBox}>
            <Users size={18} />
            <span>
              {selectedTrip.travelers_count} {Number(selectedTrip.travelers_count) === 1 ? 'viajante' : 'viajantes'}
            </span>
          </div>
        </div>
        <WeatherCard weather={weather} loading={destLoading} />
      </section>

      {error && <div className="gt-notice">Não foi possível carregar os itens: {error}</div>}

      {/* AS 11 ÁREAS */}
      <section className={styles.areasSection}>
        <div className={styles.sectionHeader}>
          <h2>As 11 Áreas do Pacote</h2>
          <p>{itemsLoading ? 'Carregando os itens…' : 'O que já foi decidido em cada área. Valores em reais.'}</p>
        </div>
        <div className={styles.areasGrid}>
          {areas.map((a) => {
            const Icon = AREA_ICONS[a.id] ?? Sparkles;
            return (
              <Link key={a.id} href={`${editHref}#area-${a.id}`} className={`${styles.areaCard} ${styles.areaLink} ${a.empty ? styles.areaEmpty : ''}`}
                title="Abrir esta área no pacote">
                <div className={styles.areaHeader}>
                  <div className={styles.areaNumberIcon}>
                    <span className={styles.areaId}>{a.number}</span>
                    <Icon size={18} className={styles.areaIcon} />
                  </div>
                  <span className={styles.areaCost}>{a.value}</span>
                </div>
                <h4 className={styles.areaName}>{a.title}</h4>
                <ul className={styles.areaLines}>
                  {a.lines.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                  {a.more > 0 && <li className={styles.areaMore}>+ {a.more} {a.more === 1 ? 'item' : 'itens'}</li>}
                </ul>
                {a.status && <span className={styles.areaStatus}>{a.status}</span>}
              </Link>
            );
          })}
        </div>
      </section>

      {/* ROTEIRO DIA A DIA */}
      <section className={styles.intelligenceSection}>
        <div className={`${styles.intelCard} ${styles.fullWidth}`}>
          <div className={styles.intelHeader}>
            <Calendar size={22} className={styles.intelIcon} />
            <h3>Roteiro dia a dia</h3>
          </div>
          <div className={styles.intelBody}>
            {plans.length === 0 ? (
              <p>Defina as datas da viagem (ou a Ida e a Volta na área 2) para ver os dias aqui.</p>
            ) : (
              <div className={styles.dayGrid}>
                {plans.map((d) => (
                  <div key={d.date} className={styles.dayCard}>
                    <span className={styles.dayLabel}>{d.label}</span>
                    {d.anchors.map((a, i) => (
                      <span key={`a${i}`} className={styles.dayAnchor}>{a}</span>
                    ))}
                    {d.items.length === 0 && d.anchors.length === 0 ? (
                      <span className={styles.dayFree}>Dia livre</span>
                    ) : (
                      d.items.map((it, i) => (
                        <span key={i} className={styles.dayItem}>
                          {it.time && <b>{it.time}</b>} {it.title}
                        </span>
                      ))
                    )}
                    {walksByDay[d.date]?.length ? ( /* R7b: só o que já foi verificado no Meu Pacote */
                      <span className={styles.dayItem} style={{ color: '#6b5b45' }}>
                        <b>A pé:</b> {daySummary(walksByDay[d.date])}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CHAMADA FINAL */}
      <section className={styles.ctaFooter}>
        <div className={styles.ctaCard}>
          {sample ? <Eye size={28} className={styles.ctaIcon} /> : <Pencil size={28} className={styles.ctaIcon} />}
          <h2>{sample ? 'Gostou deste roteiro?' : 'Quer mudar alguma coisa?'}</h2>
          <p>
            {sample
              ? 'Abra o roteiro e clique em "Adicionar aos meus roteiros" para ter uma cópia sua e editar à vontade.'
              : 'O resumo é só para ver. As mudanças são feitas no Meu Pacote (editando).'}
          </p>
          <div className={styles.ctaActions}>
            <Link href={editHref} className={styles.ctaPrimary}>
              {sample ? <Eye size={18} /> : <Pencil size={18} />}
              <span>{sample ? 'Abrir o Pacote editando (exemplo)' : 'Editar no Meu Pacote (editando)'}</span>
            </Link>
            <Link href="/discover" className={styles.ctaSecondary}>
              <Compass size={18} />
              <span>Descobrir destinos</span>
            </Link>
            <Link href="/radar" className={styles.ctaSecondary}>
              <TrendingDown size={18} />
              <span>Ver o Radar</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

function WeatherCard({ weather, loading }: { weather: WeatherResult | null; loading: boolean }) {
  if (!weather) {
    return (
      <div className={styles.weatherCard}>
        <div className={styles.weatherHeader}>
          <div className={styles.weatherIconBox}>
            <CloudSun size={26} color="#e59312" />
          </div>
          <div>
            <span className={styles.weatherSource}>Clima</span>
            <h4 className={styles.weatherTemp}>{loading ? 'Carregando…' : 'Sem dados do clima'}</h4>
          </div>
        </div>
      </div>
    );
  }
  const forecast = weather.mode === 'forecast';
  const rows = forecast
    ? weather.days.slice(0, 5).map((d) => ({
        key: d.date,
        label: dayLabel(d.date),
        icon: weatherEmoji(d.symbol),
        temp: `${d.tmax ?? '–'}° / ${d.tmin ?? '–'}°`,
        rain: d.rain > 0 ? `${d.rain} mm` : 'sem chuva',
      }))
    : weather.months.map((m) => ({
        key: String(m.month),
        label: MONTH_NAMES[m.month - 1],
        icon: climateEmoji(m.rainPerDay),
        temp: `${m.tmax ?? '–'}° / ${m.tmin ?? '–'}°`,
        rain: m.rainPerDay != null ? `${m.rainPerDay} mm/dia` : '',
      }));
  const temps = forecast
    ? weather.days.flatMap((d) => [d.tmin, d.tmax])
    : weather.months.flatMap((m) => [m.tmin, m.tmax]);
  const valid = temps.filter((t): t is number => typeof t === 'number');
  const range = valid.length ? `${Math.round(Math.min(...valid))}°C a ${Math.round(Math.max(...valid))}°C` : '—';
  return (
    <div className={styles.weatherCard}>
      <div className={styles.weatherHeader}>
        <div className={styles.weatherIconBox}>
          <CloudSun size={26} color="#e59312" />
        </div>
        <div>
          <span className={styles.weatherSource}>{forecast ? 'Previsão do tempo' : 'Clima médio na época'}</span>
          <h4 className={styles.weatherTemp}>{range}</h4>
        </div>
      </div>
      <ul className={styles.weatherList}>
        {rows.map((r) => (
          <li key={r.key}>
            <strong>{r.label}</strong> {r.icon} {r.temp} · {r.rain}
          </li>
        ))}
      </ul>
      <div className={styles.weatherAlert}>
        <Info size={15} />
        <a href={forecast ? MET_NORWAY_CREDIT_URL : NASA_POWER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
          {forecast ? 'Previsão: MET Norway' : `Média ${weather.mode === 'climate' ? weather.period : ''}: NASA POWER · a previsão aparece 9 dias antes`}
        </a>
      </div>
    </div>
  );
}

// R7b: subidas e descidas já verificadas no Meu Pacote, por dia (só leitura, não gasta cota).
function useDayWalks(items: PackageItem[], dates: string[]): Record<string, WalkResult[]> {
  const [out, setOut] = useState<Record<string, WalkResult[]>>({});
  const calItems = withCalendarCopies(items);
  const byDay = dates.map((date) => ({
    date,
    segs: daySegments(dayStops(calItems, date).stops).filter((g) => !g.skip),
  }));
  const signature = byDay.map((d) => `${d.date}:${d.segs.map((g) => g.key).join(';')}`).join('|');
  useEffect(() => {
    let off = false;
    const all = byDay.flatMap((d) => d.segs);
    if (all.length === 0) {
      setOut({});
      return;
    }
    const chunks: (typeof all)[] = [];
    for (let i = 0; i < all.length; i += MAX_SEGMENTS_PER_REQUEST) chunks.push(all.slice(i, i + MAX_SEGMENTS_PER_REQUEST));
    Promise.all(chunks.map((c) => fetchWalks(c, true))).then((answers) => {
      if (off) return;
      const found = new Map<string, WalkResult>();
      answers.forEach((a) => a.results.forEach((r) => found.set(r.key, r)));
      const next: Record<string, WalkResult[]> = {};
      byDay.forEach((d) => {
        const list = d.segs.map((g) => found.get(g.key)).filter((r): r is WalkResult => Boolean(r));
        if (list.length) next[d.date] = list;
      });
      setOut(next);
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  return out;
}
