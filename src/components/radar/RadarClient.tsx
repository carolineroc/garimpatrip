"use client";
// R7: Radar de Preços.
//   1. Mais baratos saindo da sua cidade: destinos variáveis, consultados na hora, com link de compra.
//   2. Mês mais barato para o destino dos seus pacotes (ou do roteiro de exemplo, sem login).
//   3. Rotas monitoradas: histórico diário gravado pelo robô (só rotas ligadas pelo Meu Pacote).
//   4. Câmbio do dia: dólar e euro, com a variação dos últimos 30 dias.
// As 15 rotas fixas saíram da página e o robô deixa de coletar preço para elas.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, Bell, BellOff, CalendarRange, CheckCircle2, ExternalLink, History,
  MapPin, Plane, Search, Trash2, Wallet,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useTrips } from "@/hooks/useTrips";
import { getVisitorOrigin } from "@/lib/visitorOrigin";
import {
  barHeightPct, cheapestMonth, computeRadarStats, dailyTrend, monthLabel, summarizeFx,
  type CheapDeal, type FxSummary, type MonthPrice,
} from "@/lib/radar";
import { formatBRL, shortDayMonth } from "@/lib/format";
import type { PriceRecord, Trip, UserAlert } from "@/types";
import styles from "@/styles/Radar.module.css";

const DEFAULT_ORIGIN = "GRU";
const brl = (n: number | null | undefined) => (n == null ? "—" : formatBRL(Math.round(n)).replace(",00", ""));
const dm = (iso: string | null) => (iso ? shortDayMonth(iso) : null);

function tripDates(depart: string | null, ret: string | null): string {
  if (depart && ret) return `ida ${dm(depart)} · volta ${dm(ret)}`;
  if (depart) return `ida ${dm(depart)} (só ida)`;
  return "datas flexíveis";
}

function stopsLabel(n: number | null): string | null {
  if (n == null) return null;
  return n === 0 ? "voo direto" : `${n} conexão${n > 1 ? "ões" : ""}`;
}

export function RadarClient() {
  const { supabase, user, signIn } = useAuth();

  return (
    <main className="gt-page">
      <div className={styles.container}>
        <div className={styles.topBar}>
          <div>
            <span className={styles.badge}>Radar de Preços</span>
            <h1 className={styles.title}>Radar de Preços</h1>
            <p className={styles.subtitle}>
              Passagens mais baratas saindo da sua cidade, o mês mais barato para o destino dos seus
              pacotes e o câmbio do dia.
            </p>
          </div>
        </div>

        <CheapestSection />
        <MonthsSection supabase={supabase} user={user} />
        <MonitoredSection supabase={supabase} user={user} signIn={signIn} />
        <FxSection supabase={supabase} />

        <p className={styles.disclaimer}>
          Os preços de passagem vêm das buscas recentes feitas na Aviasales e podem ter mudado. O valor
          final é confirmado no site do parceiro, na hora da compra.
        </p>
      </div>
    </main>
  );
}

// ------------------------------------------------------------------ 1. mais baratos saindo da cidade
function CheapestSection() {
  const [origin, setOrigin] = useState<string | null>(null);
  const [originName, setOriginName] = useState<string>("");
  const [typed, setTyped] = useState("");
  const [deals, setDeals] = useState<CheapDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getVisitorOrigin().then((o) => {
      if (!alive) return;
      const iata = o?.match(/\(([A-Z]{3})\)/)?.[1] ?? DEFAULT_ORIGIN;
      setOrigin(iata);
      setOriginName(o?.replace(/\s*\([A-Z]{3}\)\s*$/, "") ?? "São Paulo");
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!origin) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetch(`/api/radar/cheapest?origin=${origin}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setDeals(Array.isArray(j.deals) ? j.deals : []);
        if (j.originName && j.originName !== origin) setOriginName(j.originName);
        setError(j.error ?? null);
      })
      .catch(() => alive && setError("Não foi possível consultar as passagens agora."))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [origin]);

  const change = (e: React.FormEvent) => {
    e.preventDefault();
    const code = typed.trim().toUpperCase().match(/[A-Z]{3}/)?.[0];
    if (code) {
      setOrigin(code);
      setOriginName(code);
      setTyped("");
    }
  };

  const originLabel = origin ? `${originName || origin} (${origin})` : "";

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>
            <Plane size={20} style={{ color: "#b7791f" }} />
            <span>Mais baratos saindo de {originName || "sua cidade"}</span>
          </h2>
          <p className={styles.sectionSubtitle}>
            Os destinos com a passagem mais em conta nos próximos meses, do mais barato para o mais caro.
          </p>
        </div>
        <form className={styles.originForm} onSubmit={change}>
          <input
            className="gt-input"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Outra origem (ex.: REC)"
            aria-label="Sigla do aeroporto ou cidade de origem"
            maxLength={40}
          />
          <button type="submit" className="gt-btn gt-btn-light">Trocar</button>
        </form>
      </div>

      {loading && <p className="gt-muted">Procurando passagens…</p>}
      {!loading && error && <div className={styles.emptyAlertsCard}>{error}</div>}
      {!loading && !error && deals.length === 0 && (
        <div className={styles.emptyAlertsCard}>
          Não encontramos passagens recentes saindo de {originLabel}. Tente a sigla de uma cidade maior perto de você.
        </div>
      )}

      {!loading && deals.length > 0 && (
        <div className={styles.dealGrid}>
          {deals.map((d) => {
            const discover = `/discover?origin=${encodeURIComponent(originLabel)}&destination=${encodeURIComponent(`${d.city} (${d.destination})`)}${d.depart ? `&month=${d.depart.slice(0, 7)}` : ""}`;
            return (
              <div key={d.destination} className={styles.dealCard}>
                <div className={styles.dealTop}>
                  <div>
                    <strong className={styles.dealCity}>{d.city}</strong>
                    <span className={styles.dealCountry}>
                      {d.domestic ? "Nacional" : d.country ?? "Internacional"} · {d.destination}
                    </span>
                  </div>
                  <div className={styles.dealPriceBox}>
                    <span className={styles.dealPrice}>{brl(d.price)}</span>
                    <span className={styles.dealKind}>{d.roundTrip ? "ida e volta" : "só ida"}</span>
                  </div>
                </div>
                <span className={styles.dealMeta}>
                  {tripDates(d.depart, d.ret)}
                  {d.airline ? ` · ${d.airline}` : ""}
                  {stopsLabel(d.transfers) ? ` · ${stopsLabel(d.transfers)}` : ""}
                </span>
                <div className={styles.dealActions}>
                  <a href={d.url} target="_blank" rel="noopener noreferrer sponsored" className="gt-btn gt-btn-yellow gt-btn-sm">
                    Ver passagem <ExternalLink size={13} />
                  </a>
                  <Link href={discover} className="gt-btn gt-btn-light gt-btn-sm">
                    <Search size={13} /> Garimpar destino
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ 2. mês mais barato do destino do pacote
function MonthsSection({ supabase, user }: { supabase: ReturnType<typeof useAuth>["supabase"]; user: ReturnType<typeof useAuth>["user"] }) {
  const { trips, samples, loading: tripsLoading } = useTrips(supabase, user, undefined, { includeSamples: true });
  const withRoute = (list: Trip[]) =>
    list.filter((t) => t.origin_iata && t.destination_iata && t.origin_iata !== t.destination_iata);
  const own = withRoute(trips.filter((t) => !t.is_sample));
  const isSample = own.length === 0;
  const options = isSample ? withRoute(samples) : own;

  const [tripId, setTripId] = useState("");
  const trip = options.find((t) => t.id === tripId) ?? options[0] ?? null;
  const [months, setMonths] = useState<MonthPrice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trip) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetch(`/api/radar/months?origin=${trip.origin_iata}&destination=${trip.destination_iata}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setMonths(Array.isArray(j.months) ? j.months : []);
        setError(j.error ?? null);
      })
      .catch(() => alive && setError("Não foi possível consultar as passagens agora."))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [trip?.id, trip?.origin_iata, trip?.destination_iata]); // eslint-disable-line react-hooks/exhaustive-deps

  const best = cheapestMonth(months);
  const min = months.length ? Math.min(...months.map((m) => m.price)) : 0;
  const max = months.length ? Math.max(...months.map((m) => m.price)) : 0;

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>
            <CalendarRange size={20} style={{ color: "#b7791f" }} />
            <span>Quando é mais barato ir{isSample ? " (exemplo)" : ""}</span>
          </h2>
          <p className={styles.sectionSubtitle}>
            A menor passagem encontrada em cada mês para o destino {isSample ? "do roteiro de exemplo" : "do seu pacote"}.
          </p>
        </div>
        {options.length > 1 && (
          <select className="gt-input" value={trip?.id ?? ""} onChange={(e) => setTripId(e.target.value)} aria-label="Escolha o pacote">
            {options.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title || t.destination_city} · {t.origin_iata} → {t.destination_iata}
              </option>
            ))}
          </select>
        )}
      </div>

      {tripsLoading && <p className="gt-muted">Carregando pacotes…</p>}
      {!tripsLoading && !trip && (
        <div className={styles.emptyAlertsCard}>
          {user ? (
            <>Nenhum pacote seu tem origem e destino com aeroporto ainda. Crie um em{" "}
              <Link href="/trips" className={styles.inlineLink}>Meus Roteiros</Link>.</>
          ) : (
            <>Ainda não há roteiro de exemplo publicado.</>
          )}
        </div>
      )}

      {trip && (
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h3 className={styles.chartTitle}>
              {trip.origin_city || trip.origin_iata} → {trip.destination_city || trip.destination_iata}
              <span className={styles.routeCardCode}> ({trip.origin_iata} → {trip.destination_iata})</span>
            </h3>
          </div>
          {loading && <p className="gt-muted">Procurando passagens…</p>}
          {!loading && error && <p className="gt-muted">{error}</p>}
          {!loading && !error && months.length === 0 && (
            <p className="gt-muted">Não há passagens recentes para esta rota nos próximos meses.</p>
          )}
          {!loading && best && (
            <div className={styles.bestBox}>
              <div>
                <span className={styles.metricLabel}>Mês mais barato</span>
                <strong className={styles.bestValue}>{monthLabel(best.month)} · {brl(best.price)}</strong>
                <span className={styles.metricNote}>
                  {best.roundTrip ? "ida e volta" : "só ida"} · {tripDates(best.depart, best.ret)}
                  {best.airline ? ` · ${best.airline}` : ""}
                </span>
              </div>
              <a href={best.url} target="_blank" rel="noopener noreferrer sponsored" className="gt-btn gt-btn-yellow gt-btn-sm">
                Ver passagem <ExternalLink size={13} />
              </a>
            </div>
          )}
          {!loading && months.length > 0 && (
            <div className={styles.chart}>
              {months.map((m) => (
                <a
                  key={m.month}
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className={styles.barCol}
                  title={`${monthLabel(m.month)}: ${brl(m.price)} (${m.roundTrip ? "ida e volta" : "só ida"}) · ${tripDates(m.depart, m.ret)}`}>
                  <span className={m === best ? styles.barValueHoliday : styles.barValue}>{brl(m.price)}</span>
                  <div className={styles.barTrack}>
                    <div className={m === best ? styles.barBest : styles.bar} style={{ height: `${barHeightPct(m.price, min, max)}%` }} />
                  </div>
                  <span className={styles.barLabel}>{monthLabel(m.month)}</span>
                </a>
              ))}
            </div>
          )}
          {!loading && months.length > 0 && (
            <p className={styles.chartNote}>Clique num mês para ver a passagem no parceiro.</p>
          )}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ 3. rotas monitoradas (histórico)
function MonitoredSection({
  supabase, user, signIn,
}: {
  supabase: ReturnType<typeof useAuth>["supabase"];
  user: ReturnType<typeof useAuth>["user"];
  signIn: () => void;
}) {
  const [alerts, setAlerts] = useState<UserAlert[]>([]);
  const [routeId, setRouteId] = useState("");
  const [records, setRecords] = useState<PriceRecord[]>([]);
  const [cheapest, setCheapest] = useState<PriceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!supabase || !user) return setAlerts([]);
    const { data } = await supabase
      .from("user_route_alerts")
      .select("id, route_id, target_price, preferred_month, is_active, monitored_routes(id, origin_iata, destination_iata, route_name)")
      .order("created_at", { ascending: false });
    const list = (data ?? []) as unknown as UserAlert[];
    setAlerts(list);
    setRouteId((cur) => (list.some((a) => a.route_id === cur) ? cur : list[0]?.route_id ?? ""));
  }, [supabase, user]);

  useEffect(() => { loadAlerts(); }, [loadAlerts]);

  useEffect(() => {
    if (!supabase || !routeId) {
      setRecords([]);
      setCheapest([]);
      return;
    }
    let alive = true;
    setLoading(true);
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const since2y = new Date(Date.now() - 730 * 86_400_000).toISOString();
    Promise.all([
      supabase.from("price_history").select("flight_date, price, airline, stops, recorded_at")
        .eq("route_id", routeId).gte("recorded_at", since30).order("recorded_at", { ascending: false }).limit(1000),
      supabase.from("price_history").select("flight_date, price, airline, stops, recorded_at")
        .eq("route_id", routeId).gte("recorded_at", since2y).order("price", { ascending: true }).limit(1),
    ]).then(([recent, low]) => {
      if (!alive) return;
      setRecords((recent.data ?? []) as PriceRecord[]);
      setCheapest((low.data ?? []) as PriceRecord[]);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [supabase, routeId]);

  const stats = useMemo(() => computeRadarStats([...cheapest, ...records]), [cheapest, records]);
  const trend = useMemo(() => dailyTrend(records), [records]);
  const tMin = trend.length ? Math.min(...trend.map((t) => t.price)) : 0;
  const tMax = trend.length ? Math.max(...trend.map((t) => t.price)) : 0;

  const toggleAlert = async (a: UserAlert) => {
    if (!supabase) return;
    const { error } = await supabase.from("user_route_alerts").update({ is_active: !a.is_active }).eq("id", a.id);
    if (error) return setMsg(error.message);
    loadAlerts();
  };
  const deleteAlert = async (id: string) => {
    if (!supabase) return;
    const { error } = await supabase.from("user_route_alerts").delete().eq("id", id);
    if (error) return setMsg(error.message);
    loadAlerts();
  };

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>
            <History size={20} style={{ color: "#b7791f" }} />
            <span>Minhas rotas monitoradas</span>
          </h2>
          <p className={styles.sectionSubtitle}>
            O robô guarda todo dia o menor preço de cada rota que você ligou no Meu Pacote (editando).
          </p>
        </div>
      </div>

      {msg && <div className="gt-error" style={{ marginBottom: "1rem" }}>{msg}</div>}

      {!user ? (
        <div className={styles.emptyAlertsCard}>
          <button type="button" className={styles.inlineLink} onClick={signIn}>Entre com Google</button>{" "}
          para acompanhar até 5 rotas dos seus pacotes, com o histórico de preços de cada dia.
        </div>
      ) : alerts.length === 0 ? (
        <div className={styles.emptyAlertsCard}>
          Nenhuma rota monitorada ainda. Abra um roteiro em{" "}
          <Link href="/package" className={styles.inlineLink}>Meu Pacote (editando)</Link> e clique em{" "}
          <strong>&quot;Ativar monitoramento no Radar&quot;</strong> no card de transporte aéreo.
        </div>
      ) : (
        <>
          <div className={styles.routeGrid}>
            {alerts.map((a) => {
              const r = a.monitored_routes;
              const selected = routeId === a.route_id;
              return (
                <div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setRouteId(a.route_id)}
                  onKeyDown={(e) => e.key === "Enter" && setRouteId(a.route_id)}
                  className={`${styles.routeCard} ${selected ? styles.routeCardActive : ""} ${!a.is_active ? styles.alertOff : ""}`}>
                  <div className={styles.routeCardHeader}>
                    <div>
                      <strong className={styles.routeCardName}>{r?.origin_iata} → {r?.destination_iata}</strong>
                      <span className={styles.routeCardCode}>Alvo: {brl(Number(a.target_price))}</span>
                    </div>
                    <div style={{ display: "flex", gap: "0.3rem" }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="gt-btn gt-btn-light gt-btn-sm" onClick={() => toggleAlert(a)}
                        title={a.is_active ? "Pausar" : "Ativar"}>
                        {a.is_active ? <Bell size={12} color="#059669" /> : <BellOff size={12} />}
                      </button>
                      <button type="button" className="gt-btn gt-btn-danger gt-btn-sm" onClick={() => deleteAlert(a.id)}
                        title="Parar de monitorar">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  {selected && (
                    <span className={styles.routeActiveBadge}><CheckCircle2 size={13} /> Mostrando abaixo</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className={styles.metricsGrid}>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Menor preço na última coleta</span>
              <h3 className={`${styles.metricVal} ${styles.metricHighlight}`}>{brl(stats.todayMin)}</h3>
              {stats.diffVsAvgPct !== null && (
                <span className={stats.diffVsAvgPct <= 0 ? styles.metricGood : styles.metricBad}>
                  {Math.abs(stats.diffVsAvgPct)}% {stats.diffVsAvgPct <= 0 ? "abaixo" : "acima"} da média de 30 dias
                </span>
              )}
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Média de 30 dias</span>
              <h3 className={styles.metricVal}>{brl(stats.avg30d)}</h3>
              <span className={styles.metricNote}>
                {stats.airlines.length ? `Cias: ${stats.airlines.slice(0, 4).join(", ")}` : "Aguardando coletas"}
              </span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricLabel}>Menor preço em 2 anos</span>
              <h3 className={styles.metricVal}>{brl(stats.min2y)}</h3>
              <span className={styles.metricNote}>Histórico acumulado</span>
            </div>
          </div>

          <div className={styles.chartCard}>
            <div className={styles.chartHeader}>
              <h3 className={styles.chartTitle}>Tendência: menor preço de cada dia (só ida)</h3>
            </div>
            {loading && <p className="gt-muted">Carregando histórico…</p>}
            {!loading && trend.length === 0 && (
              <p className="gt-muted">O robô ainda não coletou preços para esta rota. A primeira coleta sai na madrugada.</p>
            )}
            {!loading && trend.length > 0 && (
              <div className={styles.chart}>
                {trend.map((t) => (
                  <div key={t.day} className={styles.barCol} title={`Coleta de ${shortDayMonth(t.day)}: ${brl(t.price)}`}>
                    <span className={t.price === tMin ? styles.barValueHoliday : styles.barValue}>{brl(t.price)}</span>
                    <div className={styles.barTrack}>
                      <div className={t.price === tMin ? styles.barBest : styles.bar} style={{ height: `${barHeightPct(t.price, tMin, tMax)}%` }} />
                    </div>
                    <span className={styles.barLabel}>{shortDayMonth(t.day)}</span>
                  </div>
                ))}
              </div>
            )}
            {!loading && trend.length > 0 && (
              <p className={styles.chartNote}>Cada barra é o dia em que o robô consultou; o valor é a passagem mais barata encontrada para os próximos 3 meses.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ 4. câmbio
function FxSection({ supabase }: { supabase: ReturnType<typeof useAuth>["supabase"] }) {
  const [fx, setFx] = useState<{ usd: FxSummary | null; eur: FxSummary | null }>({ usd: null, eur: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    Promise.all([
      fetch("/api/currency").then((r) => r.json()).catch(() => ({})),
      supabase
        ? supabase.from("exchange_rates").select("currency_pair, rate, recorded_at")
            .in("currency_pair", ["USD_BRL", "EUR_BRL"]).gte("recorded_at", since).order("recorded_at").limit(500)
            .then(({ data }) => data ?? [])
        : Promise.resolve([]),
    ]).then(([today, rows]) => {
      if (!alive) return;
      const list = rows as { currency_pair: string; rate: number; recorded_at: string }[];
      setFx({
        usd: summarizeFx(list, "USD_BRL", (today as { USD_BRL?: number | null }).USD_BRL ?? null),
        eur: summarizeFx(list, "EUR_BRL", (today as { EUR_BRL?: number | null }).EUR_BRL ?? null),
      });
      setLoading(false);
    });
    return () => { alive = false; };
  }, [supabase]);

  const card = (label: string, s: FxSummary | null) => {
    const pts = s?.points ?? [];
    const min = pts.length ? Math.min(...pts.map((p) => p.rate)) : 0;
    const max = pts.length ? Math.max(...pts.map((p) => p.rate)) : 0;
    return (
      <div className={styles.metricCard}>
        <span className={styles.metricLabel}>{label}</span>
        <h3 className={styles.metricVal}>
          {s ? `R$ ${s.now.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
        </h3>
        {s?.changePct != null ? (
          <span className={s.changePct <= 0 ? styles.metricGood : styles.metricBad}>
            {s.changePct > 0 ? "+" : ""}{s.changePct.toLocaleString("pt-BR")}% em 30 dias
            {s.changePct <= 0 ? " (ficou mais barato)" : " (ficou mais caro)"}
          </span>
        ) : (
          <span className={styles.metricNote}>{loading ? "Carregando…" : "Histórico ainda curto"}</span>
        )}
        {pts.length > 1 && (
          <div className={styles.spark} aria-hidden="true">
            {pts.map((p) => (
              <span key={p.day} style={{ height: `${barHeightPct(p.rate, min, max)}%` }} title={`${shortDayMonth(p.day)}: R$ ${p.rate.toFixed(2)}`} />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>
            <Wallet size={20} style={{ color: "#b7791f" }} />
            <span>Câmbio do dia</span>
          </h2>
          <p className={styles.sectionSubtitle}>Quanto custa 1 dólar e 1 euro em reais (cotação comercial).</p>
        </div>
      </div>
      <div className={styles.fxGrid}>
        {card("Dólar (USD)", fx.usd)}
        {card("Euro (EUR)", fx.eur)}
      </div>
      <p className={styles.chartNote}>
        <MapPin size={12} /> Para a moeda do destino do seu pacote, veja a Área 8 (Câmbio &amp; Moedas) no{" "}
        <Link href="/package" className={styles.inlineLink}>Meu Pacote (editando)</Link>{" "}
        <ArrowRight size={12} />
      </p>
    </section>
  );
}
