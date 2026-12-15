"use client";
// Etapa 4e: mapa do dia, logo abaixo do calendário.
// - Botões dos dias: mostra as paradas daquele dia (com endereço), numeradas na ordem do calendário.
// - A rota começa na hospedagem onde a pessoa acordou e termina na hospedagem daquela noite.
// - Paradas ligadas por linhas retas (não gasta cota). Travessias de barco/balsa ficam tracejadas.
// - "Mapa / Relevo": troca o fundo (OpenStreetMap ou OpenTopoMap, gratuitos e sem chave).
// - "Abrir rota do dia no Google Maps": trajeto real pelas ruas, com as paradas em ordem.
// - "Viagem toda": todos os itens com endereço, sem linhas.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Layers, Mountain, Map as MapIcon } from "lucide-react";
import type { PackageItem } from "@/types";
import { areaNumber } from "@/lib/categories";
import { dayLabel, orderDayItems, timeLabel } from "@/lib/calendar";
import { isCopy } from "@/lib/calendarCopies";
import { destOf } from "@/lib/itemKinds";
import { km } from "@/lib/autoOrganize";
import { trackedFetch } from "@/lib/browserApi"; // R2a: registra a chamada no painel

declare global {
  interface Window {
    L?: any;
  }
}

const ALL = "all";
const day = (v?: string | null) => (v ? String(v).slice(0, 10) : null);
const okCoord = (lat: unknown, lon: unknown) =>
  lat != null && lon != null && lat !== "" && lon !== "" && !isNaN(Number(lat)) && !isNaN(Number(lon));
const hasPoint = (i: PackageItem) => okCoord(i.latitude, i.longitude);
const BOAT = /(barco|lancha|balsa|ferry|catamar|escuna|saveiro|travessia|boat|bote|chalana|traineira|hidroavi)/i;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const AREA_COLORS: Record<number, string> = {
  1: "#e85d4a", // Transporte Principal
  2: "#3478c5", // Hospedagem
  3: "#ed8b26", // Passeios & Atrações
  4: "#8056b3", // Deslocamento Local
  5: "#718096", // Seguros e Outros Gastos
  6: "#2c9a69", // Alimentação
  11: "#86198f", // Dicas & Guias
};
const colorOf = (categoryId: number) => AREA_COLORS[categoryId] ?? "#e85d4a";

interface Stop {
  key: string;
  title: string;
  lat: number;
  lon: number;
  categoryId: number;
  address: string;
  time: string;
  /** "hotel-start" | "hotel-end" | "stop" */
  role: "hotel-start" | "hotel-end" | "stop";
  /** chegada a esta parada é por água (barco, balsa…) */
  boat: boolean;
  note: string;
}

function lodgingFor(items: PackageItem[], d: string) {
  const lodg = items.filter((i) => i.category_id === 2 && !isCopy(i) && hasPoint(i) && day(i.start_at));
  const sIn = (i: PackageItem) => day(i.start_at) as string;
  const sOut = (i: PackageItem) => day(i.end_at) ?? sIn(i);
  // Onde acordou: hospedagem da noite anterior
  const morning = lodg.find((i) => sIn(i) < d && d <= sOut(i)) ?? null;
  // Onde dorme: hospedagem desta noite
  const night = lodg.find((i) => sIn(i) <= d && d < sOut(i)) ?? null;
  return { morning, night };
}

function itemStop(i: PackageItem, role: Stop["role"], key: string): Stop {
  const meta = (i.meta_details ?? {}) as Record<string, unknown>;
  return {
    key,
    title: i.title || "Item do pacote",
    lat: Number(i.latitude),
    lon: Number(i.longitude),
    categoryId: i.category_id,
    address: i.address || "",
    time: role === "stop" ? timeLabel(i.cal_time) : "",
    role,
    boat: role === "stop" && BOAT.test(`${i.title} ${i.notes ?? ""} ${String(meta.cal_note ?? "")}`),
    note: typeof meta.cal_note === "string" ? meta.cal_note : "",
  };
}

/** Paradas do dia, na ordem: hospedagem (manhã) -> itens do calendário -> hospedagem (noite). */
function dayStops(items: PackageItem[], d: string): { stops: Stop[]; noAddress: number } {
  const ofDay = orderDayItems(items.filter((i) => day(i.cal_date) === d));
  const stops: Stop[] = [];
  const { morning, night } = lodgingFor(items, d);
  if (morning) stops.push(itemStop(morning, "hotel-start", `h1-${morning.id}`));
  let noAddress = 0;
  ofDay.forEach((i) => {
    if (!hasPoint(i)) {
      noAddress++;
      return;
    }
    stops.push(itemStop(i, "stop", i.id));
    // Transfer / Uber com destino: o destino vira a parada seguinte
    const dest = i.category_id === 4 ? destOf(i) : null;
    if (dest && okCoord(dest.latitude, dest.longitude)) {
      stops.push({
        ...itemStop(i, "stop", `${i.id}-dest`),
        title: `${i.title} (destino)`,
        lat: Number(dest.latitude),
        lon: Number(dest.longitude),
        address: dest.address,
        time: "",
      });
    }
  });
  if (night) stops.push(itemStop(night, "hotel-end", `h2-${night.id}`));
  return { stops, noAddress };
}

/** Links do Google Maps (até 11 pontos por link: origem + 9 paradas + destino). */
function googleLinks(stops: Stop[]): string[] {
  if (stops.length === 0) return [];
  if (stops.length === 1)
    return [`https://www.google.com/maps/search/?api=1&query=${stops[0].lat},${stops[0].lon}`];
  const links: string[] = [];
  const MAX = 11;
  for (let n = 0; n < stops.length - 1; n += MAX - 1) {
    const part = stops.slice(n, n + MAX);
    if (part.length < 2) break;
    const p = (s: Stop) => `${s.lat},${s.lon}`;
    const mid = part.slice(1, -1).map(p).join("|");
    links.push(
      `https://www.google.com/maps/dir/?api=1&origin=${p(part[0])}&destination=${p(part[part.length - 1])}` +
        (mid ? `&waypoints=${encodeURIComponent(mid)}` : ""),
    );
  }
  return links;
}

const fmtKm = (v: number) => (v < 1 ? `${Math.round(v * 1000)} m` : `${v.toFixed(1).replace(".", ",")} km`);

interface Props {
  days: string[];
  /** Itens do calendário (originais + cópias) */
  items: PackageItem[];
  destCity?: string | null;
}

export function DayRouteMap({ days, items, destCity }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const baseRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [relief, setRelief] = useState(false);
  const city = destCity || "Destino";

  // Dia inicial: hoje (se estiver na viagem) ou o primeiro dia com paradas
  const [selected, setSelected] = useState<string>(ALL);
  const [touched, setTouched] = useState(false);
  const stopsByDay = useMemo(() => {
    const m: Record<string, { stops: Stop[]; noAddress: number }> = {};
    days.forEach((d) => (m[d] = dayStops(items, d)));
    return m;
  }, [days, items]);
  useEffect(() => {
    if (touched) return;
    const today = new Date().toISOString().slice(0, 10);
    const first = days.includes(today)
      ? today
      : days.find((d) => (stopsByDay[d]?.stops ?? []).some((s) => s.role === "stop"));
    setSelected(first ?? ALL);
  }, [days, stopsByDay, touched]);
  useEffect(() => {
    if (selected !== ALL && !days.includes(selected)) setSelected(ALL);
  }, [days, selected]);

  const allStops: Stop[] = useMemo(
    () =>
      items
        .filter((i) => !isCopy(i) && hasPoint(i))
        .map((i) => ({ ...itemStop(i, "stop", i.id), time: "", boat: false })),
    [items],
  );

  const isAll = selected === ALL;
  const current = isAll ? { stops: allStops, noAddress: 0 } : stopsByDay[selected] ?? { stops: [], noAddress: 0 };
  const links = isAll ? [] : googleLinks(current.stops);
  const realStops = current.stops.filter((s) => s.role === "stop").length;

  // Carrega o Leaflet (mesmo arquivo usado antes pelo mapa consolidado)
  useEffect(() => {
    const cssId = "gt-leaflet-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }
    if (window.L) {
      setReady(true);
      return;
    }
    const scriptId = "gt-leaflet-js";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    const onLoad = () => setReady(true);
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.async = true;
      document.body.appendChild(script);
    }
    script.addEventListener("load", onLoad);
    return () => script?.removeEventListener("load", onLoad);
  }, []);

  // Cria o mapa uma vez
  useEffect(() => {
    const host = hostRef.current;
    if (!ready || !host || !window.L || mapRef.current) return;
    const map = window.L.map(host, { zoomControl: true, scrollWheelZoom: false });
    mapRef.current = map;
    layerRef.current = window.L.layerGroup().addTo(map);
    map.setView([-14.235, -51.925], 4);
    return () => {
      map.remove();
      mapRef.current = null;
      baseRef.current = null;
      layerRef.current = null;
    };
  }, [ready]);

  // Fundo: mapa comum ou relevo
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (baseRef.current) map.removeLayer(baseRef.current);
    baseRef.current = relief
      ? window.L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
          attribution:
            'Relevo: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 17,
        })
      : window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        });
    baseRef.current.addTo(map);
    baseRef.current.bringToBack();
  }, [ready, relief]);

  // Desenha as paradas do dia selecionado
  const drawKey = JSON.stringify([selected, current.stops.map((s) => [s.key, s.lat, s.lon, s.time, s.note])]);
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !map || !layer) return;
    layer.clearLayers();
    const L = window.L;
    const stops = current.stops;
    let cancelled = false;

    if (stops.length === 0) {
      // Sem paradas: centraliza no destino
      trackedFetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt&format=json`)
        .then((r) => r.json())
        .then((data) => {
          const hit = data?.results?.[0];
          if (!cancelled && hit && mapRef.current) mapRef.current.setView([hit.latitude, hit.longitude], 12);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }

    const bounds = L.latLngBounds([]);
    let n = 0;
    stops.forEach((s, k) => {
      const isHotel = s.role !== "stop";
      const label = isAll ? String(areaNumber(s.categoryId)) : isHotel ? "🏨" : String(++n);
      const bg = colorOf(s.categoryId);
      const icon = L.divIcon({
        className: "gt-day-marker",
        html: `<div style="background:${bg};width:28px;height:28px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${isHotel ? 14 : 12}px;font-weight:700;">${label}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });
      const gmaps = `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lon}`;
      const tag = s.role === "hotel-start" ? "Saída (hospedagem)" : s.role === "hotel-end" ? "Volta (hospedagem)" : "";
      const popup = `
        <div style="font-size:13px;line-height:1.4;min-width:190px;">
          ${tag ? `<span style="font-size:10px;font-weight:700;text-transform:uppercase;color:${bg};">${tag}</span>` : ""}
          <strong style="display:block;font-size:14px;margin:2px 0 4px;color:#1e293b;">${esc(s.title)}</strong>
          ${s.time ? `<div style="color:#334155;font-size:12px;">🕒 ${esc(s.time)}</div>` : ""}
          ${s.address ? `<div style="color:#64748b;font-size:12px;margin-bottom:4px;">📍 ${esc(s.address)}</div>` : ""}
          ${s.note ? `<div style="color:#475569;font-size:12px;font-style:italic;">${esc(s.note)}</div>` : ""}
          <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;font-weight:600;font-size:12px;">Abrir no Google Maps ↗</a>
        </div>`;
      L.marker([s.lat, s.lon], { icon }).bindPopup(popup).addTo(layer);
      bounds.extend([s.lat, s.lon]);

      // Linha reta até a parada anterior
      if (!isAll && k > 0) {
        const prev = stops[k - 1];
        if (prev.lat === s.lat && prev.lon === s.lon) return;
        L.polyline(
          [
            [prev.lat, prev.lon],
            [s.lat, s.lon],
          ],
          s.boat
            ? { color: "#0284c7", weight: 3, opacity: 0.9, dashArray: "6 8" }
            : { color: "#d97706", weight: 3, opacity: 0.85 },
        )
          .bindTooltip(`${s.boat ? "Travessia por água · " : ""}${fmtKm(km(prev, s))} em linha reta`, { sticky: true })
          .addTo(layer);
      }
    });
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    // O mapa pode ter nascido escondido (aba/celular): recalcula o tamanho
    setTimeout(() => mapRef.current?.invalidateSize(), 50);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, drawKey]);

  if (days.length === 0 && allStops.length === 0) return null;

  const chip = (active: boolean): React.CSSProperties => ({
    flex: "0 0 auto",
    padding: "0.35rem 0.7rem",
    borderRadius: 999,
    border: `1px solid ${active ? "#0f172a" : "#cbd5e1"}`,
    background: active ? "#0f172a" : "#fff",
    color: active ? "#fff" : "#334155",
    fontSize: "0.8rem",
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  });

  return (
    <section style={{ marginTop: "1.25rem" }} aria-label="Mapa do dia">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem", marginBottom: "0.6rem" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", fontWeight: 700, color: "#d97706", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          <Layers size={15} /> Mapa do dia
        </span>
        <div style={{ display: "inline-flex", gap: "0.4rem", flexWrap: "wrap" }}>
          <button type="button" className="gt-btn gt-btn-light gt-btn-sm" onClick={() => setRelief((v) => !v)} aria-pressed={relief} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
            {relief ? <MapIcon size={14} /> : <Mountain size={14} />} {relief ? "Mapa" : "Relevo"}
          </button>
          {links.map((href, k) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn-dark gt-btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
              <ExternalLink size={14} />
              {links.length > 1 ? `Rota no Google Maps (parte ${k + 1})` : "Abrir rota do dia no Google Maps"}
            </a>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.4rem", overflowX: "auto", paddingBottom: "0.4rem", marginBottom: "0.6rem" }} role="tablist" aria-label="Escolha o dia do mapa">
        <button type="button" role="tab" aria-selected={isAll} style={chip(isAll)} onClick={() => { setTouched(true); setSelected(ALL); }}>
          Viagem toda
        </button>
        {days.map((d) => {
          const count = (stopsByDay[d]?.stops ?? []).filter((s) => s.role === "stop").length;
          return (
            <button key={d} type="button" role="tab" aria-selected={selected === d} style={chip(selected === d)} onClick={() => { setTouched(true); setSelected(d); }}>
              {dayLabel(d)}{count ? ` · ${count}` : ""}
            </button>
          );
        })}
      </div>

      <div
        ref={hostRef}
        style={{ width: "100%", height: "380px", borderRadius: "0.75rem", background: "#e2e8f0", overflow: "hidden", border: "1px solid #cbd5e1", position: "relative", zIndex: 1 }}
        role="application"
        aria-label={isAll ? `Mapa da viagem em ${city}` : `Mapa do dia ${dayLabel(selected)}`}
      />

      <div style={{ marginTop: "0.6rem", fontSize: "0.85rem", color: "#475569" }}>
        {isAll ? (
          <p style={{ margin: 0 }}>
            {allStops.length
              ? `${allStops.length} local(is) com endereço no pacote. Os números são as áreas do pacote.`
              : `Nenhum item com endereço ainda. Adicione endereços para ver os locais em ${city}.`}
          </p>
        ) : realStops === 0 ? (
          <p style={{ margin: 0 }}>
            Nenhuma parada com endereço neste dia.
            {current.noAddress > 0 ? ` ${current.noAddress} item(ns) sem endereço ficam só no calendário.` : ""}
          </p>
        ) : (
          <>
            <ol style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.2rem" }}>
              {current.stops.map((s, k) => {
                const prev = current.stops[k - 1];
                const dist = prev ? fmtKm(km(prev, s)) : "";
                const isHotel = s.role !== "stop";
                return (
                  <li key={s.key} style={{ listStyle: isHotel ? "none" : undefined, marginLeft: isHotel ? "-1.2rem" : 0 }}>
                    {isHotel ? "🏨 " : ""}
                    {s.time ? <strong>{s.time} · </strong> : null}
                    {s.title}
                    {dist ? <span style={{ color: "#94a3b8" }}> · {s.boat ? "travessia por água, " : ""}{dist}</span> : null}
                  </li>
                );
              })}
            </ol>
            <p style={{ margin: "0.4rem 0 0", fontSize: "0.78rem", color: "#94a3b8" }}>
              Distâncias em linha reta. O trajeto real pelas ruas abre no Google Maps.
              {current.stops.some((s) => s.boat) ? " Travessias por água aparecem tracejadas e o Google Maps pode não traçá-las." : ""}
              {current.noAddress > 0 ? ` ${current.noAddress} item(ns) sem endereço ficam só no calendário.` : ""}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
