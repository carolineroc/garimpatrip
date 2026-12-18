"use client";
// Tela Descobrir: busca multi-provedores com autocomplete, categorias claras e integração de rotas/experiências.
import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/events/client"; // R5
import Link from "next/link";
import {
  Search,
  Plus,
  Sparkles,
  ExternalLink,
  Compass,
  Plane,
  Bus,
  Building,
  Ticket,
  Globe,
  MapPin,
  Calendar,
  AlertCircle,
  CheckCircle,
  HelpCircle,
  BookmarkPlus,
  ArrowRight,
  TrendingDown,
  Utensils,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useTrips } from "@/hooks/useTrips";
import { TripPicker } from "@/components/TripPicker";
import { AutocompleteInput } from "@/components/search/AutocompleteInput";
import { cleanCity, slugifyCity, extractIata } from "@/lib/iata";
import { formatBRL, parseMoney } from "@/lib/format";
import { promptTripDates } from "@/lib/tripDates";
import { airportFor } from "@/lib/airports"; // Etapa 2c4
import type { SearchResponse, SearchResult } from "@/types";
import styles from "@/styles/Discover.module.css";
import { coordsFor } from "@/lib/placeCoords";
import { linkDestination } from "@/lib/destinations/client"; // R6
import { getVisitorOrigin } from "@/lib/visitorOrigin";
import { BOOKING_SEARCH_URL, BRAVE_SEARCH_URL, CIVITATIS_SEARCH_URL, DUCKDUCKGO_SEARCH_URL, GETYOURGUIDE_SEARCH_URL, GOOGLE_FLIGHTS_URL, GOOGLE_MAPS_SEARCH_URL, GOOGLE_SEARCH_URL, TRIPADVISOR_SEARCH_URL, VIATOR_SEARCH_URL, YOUTUBE_SEARCH_URL } from "@/lib/thirdPartyUrls/externalUrls";

const DEFAULT_ORIGIN = "São Paulo (GRU)";
const DEFAULT_DESTINATION = "Paraty, Brasil";
// Etapa 2c: "Mostrar mais" nos Passeios e no Onde comer (15 primeiros, depois +10)
const FIRST_PAGE = 15;
const PAGE_STEP = 10;

interface DiscoverData {
  origin: string;
  destination: string;
  month?: string | null;
  flights: SearchResponse;
  hotels: SearchResponse;
  tours: SearchResponse;
  food?: SearchResponse;
  transport: SearchResponse;
  web: SearchResponse;
  results: SearchResult[];
}

interface DiscoverClientProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialBudget?: string;
  initialMonth?: string;
}

export function DiscoverClient({
  initialOrigin,
  initialDestination,
  initialBudget,
  initialMonth,
}: DiscoverClientProps = {}) {
  const { supabase, user, signIn } = useAuth();
  const {
    trips,
    selectedTrip,
    selectedId,
    setSelectedId,
    reload,
    loading: tripsLoading,
  } = useTrips(supabase, user);

  const [origin, setOrigin] = useState(initialOrigin || DEFAULT_ORIGIN);
  const [destination, setDestination] = useState(
    initialDestination || DEFAULT_DESTINATION,
  );
  const [month, setMonth] = useState(initialMonth || "");
  const [budget, setBudget] = useState(initialBudget || "3500");

  const [data, setData] = useState<DiscoverData | null>(null);
  const [activeTab, setActiveTab] = useState<
    "all" | "flights" | "transport" | "hotels" | "tours" | "food" | "web"
  >("all");
  const [searching, setSearching] = useState(false);
  const [toursVisible, setToursVisible] = useState(FIRST_PAGE);
  const [foodVisible, setFoodVisible] = useState(FIRST_PAGE);
  // nova busca volta a mostrar só os 15 primeiros
  useEffect(() => {
    setToursVisible(FIRST_PAGE);
    setFoodVisible(FIRST_PAGE);
  }, [data]);
  // Restaura busca anterior do sessionStorage se tiver menos de 1 hora
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem("gt_discover_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        const age = Date.now() - (parsed.timestamp || 0);
        if (age < 3600 * 1000 && parsed.data) {
          setOrigin(parsed.origin || "");
          setDestination(parsed.destination || "");
          setMonth(parsed.month || "");
          setSearched({
            origin: parsed.origin || "",
            destination: parsed.destination || "",
            month: parsed.month || "",
          });
          setData(parsed.data);
        }
      }
    } catch {}
  }, []);

  const [searched, setSearched] = useState<{
    origin: string;
    destination: string;
    month: string;
  } | null>(null);

  const [savedUrls, setSavedUrls] = useState<Set<string>>(new Set());

  // Sincroniza itens ja guardados no pacote da viagem ativa selecionada
  useEffect(() => {
    if (!supabase || !selectedId) {
      setSavedUrls(new Set());
      return;
    }
    let isMounted = true;
    supabase
      .from("package_items")
      .select("external_url, meta_details")
      .eq("trip_id", selectedId)
      .then(({ data }) => {
        if (!isMounted || !data) return;
        const urls = new Set<string>();
        for (const row of data) {
          if (row.external_url) urls.add(row.external_url);
          const rawId = (row.meta_details as any)?.raw_payload?.id;
          if (rawId) urls.add(String(rawId));
        }
        setSavedUrls(urls);
      });
    return () => {
      isMounted = false;
    };
  }, [supabase, selectedId]);
  const [message, setMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [creatingTrip, setCreatingTrip] = useState(false);

  // Campos para o "Garimpo Livre" colar link manual na Caixa
  const [manualTitle, setManualTitle] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const runSearch = async (orig: string, dest: string, m: string) => {
    setSearching(true);
    setMessage(null);
    try {
      const qs = new URLSearchParams({
        origin: orig,
        destination: dest,
      });
      if (m && m.trim().length > 0) {
        qs.set("month", m.trim());
      }
      // R2e: coordenadas do lugar escolhido na lista
      const coords = coordsFor(dest);
      if (coords) {
        qs.set("lat", String(coords.lat));
        qs.set("lon", String(coords.lon));
      }
      const res = await fetch(`/api/discover/search?${qs.toString()}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Não foi possível buscar.");
      }
      const resData = (await res.json()) as DiscoverData;
      setData(resData);
    } catch (err: any) {
      setMessage({
        type: "error",
        text: err.message || "Erro ao realizar a busca.",
      });
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim()) {
      return setMessage({
        type: "error",
        text: "Informe um destino para pesquisar.",
      });
    }
    setSearched({ origin, destination, month });
    try {
      window.localStorage.setItem(
        "garimpatrip:lastDiscoverSearch",
        JSON.stringify({ origin, destination, month, budget }),
      );
    } catch {}
    runSearch(origin, destination, month);
  };

  // Abre parâmetros vindos da home; sem parâmetros, restaura a última pesquisa local.
  useEffect(() => {
    if (initialDestination && !initialOrigin) {
      // R2e: veio sem origem: localiza antes de pesquisar
      const dest = initialDestination;
      const m = initialMonth || "";
      setDestination(dest);
      setMonth(m);
      if (initialBudget) setBudget(initialBudget);
      getVisitorOrigin().then((located) => {
        const orig = located || DEFAULT_ORIGIN;
        setOrigin(orig);
        setSearched({ origin: orig, destination: dest, month: m });
        runSearch(orig, dest, m);
      });
      return;
    }
    if (initialDestination) {
      const orig = initialOrigin || DEFAULT_ORIGIN;
      const dest = initialDestination;
      const m = initialMonth || "";
      setOrigin(orig);
      setDestination(dest);
      setMonth(m);
      if (initialBudget) setBudget(initialBudget);
      setSearched({ origin: orig, destination: dest, month: m });
      try {
        window.localStorage.setItem(
          "garimpatrip:lastDiscoverSearch",
          JSON.stringify({
            origin: orig,
            destination: dest,
            month: m,
            budget: initialBudget || budget,
          }),
        );
      } catch {}
      runSearch(orig, dest, m);
      return;
    }
    try {
      const saved = JSON.parse(
        window.localStorage.getItem("garimpatrip:lastDiscoverSearch") || "null",
      );
      if (saved?.destination) {
        // R2e: o destino volta, mas a origem é sempre a da localização atual
        const dest = saved.destination;
        const m = saved.month || "";
        setDestination(dest);
        setMonth(m);
        if (saved.budget) setBudget(saved.budget);
        getVisitorOrigin().then((located) => {
          const orig = located || DEFAULT_ORIGIN;
          setOrigin(orig);
          setSearched({ origin: orig, destination: dest, month: m });
          runSearch(orig, dest, m);
        });
        return;
      }
    } catch {}
    // R2e: primeira visita: só preenche a origem pela localização
    getVisitorOrigin().then((located) => {
      if (located) setOrigin(located);
    });
    // A restauração deve ocorrer apenas quando os parâmetros iniciais mudarem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrigin, initialDestination, initialMonth, initialBudget]);

  // Garante perfil antes de criar viagem
  const ensureProfile = async () => {
    if (!supabase || !user) return;
    try {
      await supabase.from("profiles").upsert(
        {
          id: user.id,
          email: user.email || "",
          full_name: (
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            "Viajante"
          ).slice(0, 100),
          avatar_url: user.user_metadata?.avatar_url || null,
          last_sign_in_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
    } catch {}
  };

  const createTrip = async () => {
    if (!supabase || !user) return signIn();
    const dest = searched?.destination || destination;
    if (!dest.trim())
      return setMessage({
        type: "error",
        text: "Informe um destino antes de criar a viagem.",
      });
    setCreatingTrip(true);
    setMessage(null);
    try {
      await ensureProfile();
      // const budgetNum = parseMoney(budget) || 3500;
      // const { data: trip, error } = await supabase
      //   .from("trips")
      //   .insert({
      //     user_id: user.id,
      //     title: `Roteiro ${cleanCity(dest)}`,
      //     destination: dest,
      //     origin: searched?.origin || origin || "São Paulo",
      //     departure_date: searched?.month ? `${searched.month}-10` : null,
      //     return_date: searched?.month ? `${searched.month}-17` : null,
      //     total_budget: budgetNum,
      //     status: "planning",
      //   })
      //   .select()
      //   .single();
      const budgetNum = parseMoney(budget) || 3500;
      const destCity = cleanCity(dest).slice(0, 100);
      const originCity = cleanCity(
        searched?.origin || origin || "São Paulo",
      ).slice(0, 100);
      const { data: trip, error } = await supabase
        .from("trips")
        .insert({
          user_id: user.id,
          title: `Roteiro ${destCity}`.slice(0, 150),
          origin_city: originCity,
          origin_iata: extractIata(searched?.origin || origin) || null,
          destination_city: destCity,
          destination_iata: extractIata(dest) || null,
          start_date: searched?.month ? `${searched.month}-10` : null,
          end_date: searched?.month ? `${searched.month}-17` : null,
          is_flexible_dates: true,
          travelers_count: 1,
          budget_limit: budgetNum,
          status: "planejamento",
        })
        .select()
        .single();

      if (error) throw error;
      trackEvent("trip_created", { destination: destCity, source: "descobrir" }); // R5
      // R6: liga a viagem ao destino (fuso, moeda e foto). Não espera: a viagem já está criada.
      void linkDestination({ label: dest, tripId: trip.id, iata: extractIata(dest) || null });
      await reload();
      setSelectedId(trip.id);
      setMessage({
        type: "ok",
        text: `Viagem para "${cleanCity(dest)}" criada com sucesso! Selecionada acima.`,
      });
    } catch (err: any) {
      setMessage({
        type: "error",
        text: err.message || "Não foi possível criar a viagem.",
      });
    } finally {
      setCreatingTrip(false);
    }
  };

  // Mapeamento oficial para as 11 macrocategorias do GarimpaTrip
  const CATEGORY_MAP: Record<string, { id: number; name: string }> = {
    flight: { id: 1, name: "Transporte Principal" },
    transport: { id: 4, name: "Deslocamento Local" },
    hotel: { id: 2, name: "Hospedagem & Pousadas" },
    tour: { id: 3, name: "Passeios & Atrações" },
    doc: { id: 5, name: "Seguros e Outros Gastos" }, // Etapa 3a (checkbox)
    food: { id: 6, name: "Alimentação" }, // Etapa 3a (checkbox)
    web: { id: 11, name: "Dicas de Roteiro & Guias" },
    web_idea: { id: 11, name: "Dicas de Roteiro & Guias" },
  };

  // Sincroniza itens já salvos no pacote ativo para não permitir duplicatas
  useEffect(() => {
    if (!supabase || !user || !selectedId) return;
    supabase
      .from("package_items")
      .select("title, external_url, meta_details")
      .eq("trip_id", selectedId)
      .then(({ data }) => {
        if (data) {
          const keys = new Set<string>();
          data.forEach((row: any) => {
            if (row.external_url) keys.add(row.external_url);
            if (row.title) keys.add(row.title);
            const raw = row.meta_details?.raw_payload;
            if (raw?.place_id) keys.add(`geo-${raw.place_id}`);
            if (raw?.xid) keys.add(`tour-${raw.xid}`);
            // Etapa 2c: o id do resultado (otm-..., geo-...) para o selo "Guardado"
            if (raw?.xid) keys.add(`otm-${raw.xid}`);
            const resultId = row.meta_details?.result_id;
            if (resultId) keys.add(String(resultId));
          });
          setSavedUrls(keys);
        }
      });
  }, [supabase, user, selectedId]);

  // Etapa 1b2: voo da busca vira dois trechos (Ida e Volta) com datas da cotação
  const toLocalDateTime = (v: unknown): string | null => {
    if (!v || typeof v !== "string") return null;
    const m = v.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (m) return `${m[1]}T${m[2]}:00`;
    const d = v.match(/^(\d{4}-\d{2}-\d{2})$/);
    return d ? `${d[1]}T00:00:00` : null;
  };

  const saveFlightRoundTrip = async (item: SearchResult, itemKey: string) => {
    if (!supabase || !selectedId) return;
    const raw = (item.raw || {}) as any;
    const origin = String(raw.origin || "").toUpperCase();
    const dest = String(raw.destination || "").toUpperCase();
    const airline = raw.airline ? String(raw.airline) : "Cia Aérea";
    const departAt = toLocalDateTime(raw.departure_at);
    const returnAt = toLocalDateTime(raw.return_at);
    // Etapa 2c4: Ida (chegada) e Volta (saída) acontecem no aeroporto do destino
    const destAirport = airportFor(raw.destination_airport, dest);
    const airportFields = destAirport
      ? { address: destAirport.name, latitude: destAirport.lat, longitude: destAirport.lon }
      : { address: dest ? `Aeroporto de ${cleanDest} (${dest})` : null, latitude: null, longitude: null };

    try {
      await ensureProfile();

      // O banco aceita uma única Ida e uma única Volta por viagem
      const { data: legs, error: legErr } = await supabase
        .from("package_items")
        .select("trip_leg")
        .eq("trip_id", selectedId)
        .not("trip_leg", "is", null);
      if (legErr) throw legErr;
      if (legs && legs.length > 0) {
        toast.warning(`${activeTrip?.title || "Este roteiro"} já tem trecho de Ida ou Volta.`, {
          description:
            "Exclua o voo atual no Transporte Principal (ou mude para \"Outro trecho\") antes de guardar outra cotação.",
        });
        return;
      }

      const common = {
        trip_id: selectedId,
        category_id: 1,
        status: "planejado",
        currency: item.currency || "BRL",
        external_url: item.url || null,
        meta_details: {
          provider: item.source,
          category_code: item.category,
          source_type: item.source_type,
          raw_payload: raw,
          price_found_at: new Date().toISOString(), // R6d: hora do preço no card do aéreo
        },
      };

      const { error } = await supabase.from("package_items").insert([
        {
          ...common,
          title: `${origin} → ${dest} (${airline})`.slice(0, 200),
          trip_leg: "ida",
          start_at: departAt,
          end_at: null,
          estimated_cost: item.price ? Number(item.price) : 0,
          notes: `Ida • ${item.description || ""}`.slice(0, 500),
          ...airportFields, // Etapa 2c4
        },
        {
          ...common,
          title: `${dest} → ${origin} (${airline})`.slice(0, 200),
          trip_leg: "volta",
          start_at: returnAt,
          end_at: null,
          estimated_cost: 0,
          notes: "Volta • Valor incluído no item de Ida (passagem ida e volta).",
          ...airportFields, // Etapa 2c4: a Volta sai do aeroporto do destino
        },
      ]);
      if (error) throw error;
      trackEvent("package_item_added", { source: "descobrir", category_id: 1, count: 2 }); // R5

      setSavedUrls((prev) => new Set(prev).add(itemKey));
      toast.success(`Ida e Volta guardadas em ${activeTrip?.title || "seu Roteiro"}!`, {
        description:
          "Horários vêm da cotação e podem mudar. Confira a chegada quando comprar a passagem.",
      });
      // Etapa 1c2: o roteiro recebe as datas de embarque da cotação
      if (activeTrip) {
        promptTripDates(supabase, activeTrip, departAt ? departAt.slice(0, 10) : null, returnAt ? returnAt.slice(0, 10) : null, reload);
      }
    } catch (err: any) {
      toast.error("Não foi possível guardar o voo.", {
        description: err?.message || "Tente novamente.",
      });
    }
  };

  // Salva no Pacote Oficial com extração automática de coordenadas e endereço
  const saveToPackage = async (item: SearchResult) => {
    if (!supabase || !user) return signIn();
    if (!selectedId) {
      return setMessage({
        type: "error",
        text: "Selecione ou crie uma viagem ativa para guardar itens no seu Roteiro.",
      });
    }

    const itemKey = item.id || item.url || item.title;
    if (savedUrls.has(itemKey)) return;

    // Etapa 1b2: voos viram Ida + Volta
    if (item.category === "flight") return saveFlightRoundTrip(item, itemKey);


    const catInfo = CATEGORY_MAP[item.category] || {
      id: 3,
      name: "Passeios & Atrações",
    };
    const raw = (item.raw || {}) as any;

    let lat: number | null = null;
    let lon: number | null = null;
    let address: string | null = null;
    let placeId: string | null = null;

    if (raw.lat != null && raw.lon != null) {
      lat = Number(raw.lat);
      lon = Number(raw.lon);
    } else if (raw.latitude != null && raw.longitude != null) {
      lat = Number(raw.latitude);
      lon = Number(raw.longitude);
    }

    if (raw.address) {
      address = String(raw.address).slice(0, 300);
    } else if (raw.destination_iata) {
      address = `Aeroporto de ${cleanDest} (${raw.destination_iata})`;
    } else if (
      lat != null &&
      lon != null &&
      (item.category === "tour" || item.category === "food" || item.category === "hotel" || item.category === "transport") // Etapa 2c3: + transporte
    ) {
      // Etapa 2c: a OpenTripMap só traz o ponto no mapa; o endereço vem dele
      try {
        const r = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
        const j = await r.json();
        if (j?.address) address = String(j.address).slice(0, 300);
      } catch {}
      if (!address) address = `${item.title}, ${cleanDest}`;
    } else if (item.category === "hotel" || item.category === "tour") {
      // Etapa 2c2: sem ponto no mapa, procura o lugar pelo nome; se não achar, fica vazio
      try {
        const q = new URLSearchParams({ text: `${item.title}, ${cleanDest}`, city: cleanDest });
        const r = await fetch(`/api/geo/search?${q.toString()}`);
        const j = await r.json();
        if (j?.address && j.lat != null && j.lon != null) {
          address = String(j.address).slice(0, 300);
          lat = Number(j.lat);
          lon = Number(j.lon);
        }
      } catch {}
    }

    // Etapa 2c3: endereço sem o nome do lugar repetido na frente
    if (address && address.toLowerCase().startsWith(`${item.title}, `.toLowerCase())) {
      address = address.slice(item.title.length + 2).trim() || address;
    }
    // Etapa 2c3: observação não repete o endereço
    const noteText =
      item.description && !(address && address.toLowerCase().includes(item.description.trim().toLowerCase()))
        ? item.description.slice(0, 500)
        : null;
    // Etapa 2c3: tipo do deslocamento (card 5)
    const transportKind =
      catInfo.id === 4 ? (item.source === "Locadora de veículos" ? "carro" : "outro") : null;

    if (raw.place_id || raw.xid) {
      placeId = String(raw.place_id || raw.xid).slice(0, 150);
    }

    // Etapa 2c4: hospedagem já vem com check-in/check-out = chegada/partida do destino
    let hotelDates: { start_at: string; end_at: string } | null = null;
    if (catInfo.id === 2) {
      try {
        const { data: rows } = await supabase
          .from("package_items")
          .select("category_id, trip_leg, start_at, end_at")
          .eq("trip_id", selectedId)
          .in("category_id", [1, 2]);
        const ida = (rows || []).find((r: any) => r.category_id === 1 && r.trip_leg === "ida");
        const volta = (rows || []).find((r: any) => r.category_id === 1 && r.trip_leg === "volta");
        const otherHotel = (rows || []).some((r: any) => r.category_id === 2 && (r.start_at || r.end_at));
        const arr = String(ida?.end_at || ida?.start_at || "").slice(0, 10);
        const dep = String(volta?.start_at || "").slice(0, 10);
        if (!otherHotel && arr && dep && dep > arr) {
          hotelDates = { start_at: `${arr}T00:00:00`, end_at: `${dep}T00:00:00` };
        }
      } catch {}
    }

    try {
      await ensureProfile();
      const { error } = await supabase.from("package_items").insert({
        trip_id: selectedId,
        category_id: catInfo.id,
        title: item.title.slice(0, 200),
        status: "planejado",
        estimated_cost: item.price ? Number(item.price) : 0,
        currency: item.currency || "BRL",
        external_url: item.url || null,
        notes: noteText, // Etapa 2c3
        address,
        latitude: lat,
        longitude: lon,
        place_id: placeId,
        ...(hotelDates || {}), // Etapa 2c4
        meta_details: {
          ...(transportKind ? { kind: transportKind } : {}), // Etapa 2c3
          result_id: item.id || null,
          provider: item.source,
          category_code: item.category,
          source_type: item.source_type,
          raw_payload: raw,
        },
      });

      if (error) throw error;
      trackEvent("package_item_added", { source: "descobrir", category_id: catInfo.id, count: 1 }); // R5

      setSavedUrls((prev) => new Set(prev).add(itemKey));
      if (hotelDates) {
        const br = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}`;
        toast.info("Check-in e check-out preenchidos.", {
          duration: 8000,
          description: `${br(hotelDates.start_at)} a ${br(hotelDates.end_at)}, do dia da chegada ao dia da partida do destino. Ajuste no Meu Pacote (editando) se for ficar em mais de um lugar.`,
        });
      }

      setMessage({
        type: "ok",
        text: `"${item.title.slice(0, 35)}" guardado em ${activeTrip?.title || "seu Roteiro"}!`,
      });
    } catch (err: any) {
      setMessage({
        type: "error",
        text: err.message || "Erro ao guardar no Roteiro.",
      });
    }
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUrl.trim() || !manualTitle.trim()) {
      return setMessage({
        type: "error",
        text: "Preencha o título e o link para guardar.",
      });
    }
    const fakeItem: SearchResult = {
      id: `manual-${Date.now()}`,
      category: "web",
      source_type: "manual",
      source: "Garimpo Livre",
      title: manualTitle.trim(),
      description: "Link salvo via Garimpo Livre",
      price: null,
      currency: "BRL",
      url: manualUrl.trim(),
      raw: { address: null, notes: "Dica externa" },
    };
    setSavingManual(true);
    await saveToPackage(fakeItem);
    setSavingManual(false);
    setManualTitle("");
    setManualUrl("");
  };

  const cleanDest = cleanCity(searched?.destination || destination);
  const cleanOrig = cleanCity(searched?.origin || origin);
  const fullDestinationForSearch = (searched?.destination || destination)
    .replace(/\([A-Za-z]{3}\)\s*$/, "")
    .trim();

  const flightsList = data?.flights?.results || [];
  const transportList = data?.transport?.results || [];
  const hotelsList = data?.hotels?.results || [];
  const toursList = data?.tours?.results || [];
  const foodList = data?.food?.results || [];
  const isSaved = (item: SearchResult) =>
    savedUrls.has(item.id) || (!!item.url && savedUrls.has(item.url));
  const webList = data?.web?.results || [];
  const webNotice = data?.web?.notice;
  const isWebDegraded = data?.web?.degraded;
  const webFallback = data?.web?.fallbackUrls;

  const activeTrip = trips.find((t) => t.id === selectedId);
  const activeTripName =
    activeTrip?.destination_city || activeTrip?.title || "Roteiro";

  const getSaveLabel = (saved: boolean) => {
    if (saved) return `Guardado em ${activeTripName}`;
    if (!selectedId) return "Guardar";
    return `Guardar em ${activeTripName}`;
  };

  return (
    <div className={styles.container}>
      {/* SELETOR DE VIAGEM ATIVA NO TOPO */}
      <section className={styles.tripBar}>
        <div className={styles.tripBarContent}>
          <div className={styles.tripBarLeft}>
            <Compass size={20} className={styles.tripIcon} />
            <div>
              <span className={styles.tripBarLabel}>Sua Viagem Ativa:</span>
              <TripPicker
                trips={trips}
                selectedId={selectedId}
                onChange={setSelectedId}
                loading={tripsLoading}
              />
            </div>
          </div>
          <button
            type="button"
            className={styles.createTripBtn}
            onClick={createTrip}
            disabled={creatingTrip}>
            <Plus size={16} />
            <span>
              {creatingTrip
                ? "Criando..."
                : `Criar Viagem para ${cleanDest || "Destino"}`}
            </span>
          </button>
        </div>
        {/* ALERTA CASO A BUSCA SEJA DIFERENTE DO ROTEIRO ATIVO */}
        {Boolean(
          selectedId &&
          activeTrip &&
          cleanDest &&
          !activeTripName.toLowerCase().includes(cleanDest.toLowerCase()) &&
          !cleanDest.toLowerCase().includes(activeTripName.toLowerCase()),
        ) && (
          <div className={styles.tripMismatchAlert}>
            <AlertCircle size={18} className={styles.tripMismatchIcon} />
            <div className={styles.tripMismatchText}>
              <strong>Atenção ao Roteiro:</strong> Sua viagem ativa é{" "}
              <u>{activeTripName}</u>, mas você está pesquisando{" "}
              <u>{cleanDest}</u>. Os itens que você guardar irão para o pacote
              de <strong>{activeTripName}</strong>.
            </div>
            <button
              type="button"
              className={styles.createTripBtnAlt}
              onClick={createTrip}
              disabled={creatingTrip}>
              <Plus size={14} />
              <span>Criar Roteiro para {cleanDest}</span>
            </button>
          </div>
        )}
      </section>

      {/* CABEÇALHO E FORMULÁRIO DE BUSCA */}
      <section className={styles.heroSection}>
        <div className={styles.heroHeader}>
          <h1 className={styles.title}>
            Descobrir <span className={styles.highlight}>Destinos & Rotas</span>
          </h1>
          <p className={styles.subtitle}>
            Garimpe voos, trajetos de ônibus, hospedagens, experiências
            culturais e dicas livres em uma única busca transparente.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className={styles.searchForm}>
          <div className={styles.inputGroup}>
            <label className={styles.label}>
              <MapPin size={15} /> Origem
            </label>
            <AutocompleteInput
              value={origin}
              onChange={setOrigin}
              placeholder="Ex.: São Paulo (GRU), Brasil"
            />
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label}>
              <MapPin size={15} /> Destino
            </label>
            <AutocompleteInput
              value={destination}
              onChange={setDestination}
              placeholder="Ex.: Paraty, Brasil ou Salvador (SSA)"
            />
          </div>

          <div className={styles.inputGroupSmall}>
            <label className={styles.label}>
              <Calendar size={15} /> Mês de Ida
            </label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={styles.inputField}
              placeholder="Qualquer época"
            />
            <span className={styles.fieldNote}>Opcional (flexível)</span>
          </div>

          <div className={styles.inputGroupSmall}>
            <label className={styles.label}>
              <TrendingDown size={15} /> Teto (R$)
            </label>
            <input
              type="text"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className={styles.inputField}
              placeholder="3500"
            />
          </div>

          <button
            type="submit"
            className={styles.submitBtn}
            disabled={searching}>
            <Search size={18} />
            <span>{searching ? "Garimpando..." : "Garimpar"}</span>
          </button>
        </form>

        {message && (
          <div
            className={message.type === "ok" ? styles.msgOk : styles.msgError}>
            {message.type === "ok" ? (
              <CheckCircle size={18} />
            ) : (
              <AlertCircle size={18} />
            )}
            <span>{message.text}</span>
          </div>
        )}
      </section>

      {/* ABAS / FILTROS DE NAVEGAÇÃO DOS RESULTADOS */}
      {data && (
        <section className={styles.tabsSection}>
          <div className={styles.tabsBar}>
            <button
              className={activeTab === "all" ? styles.tabActive : styles.tab}
              onClick={() => setActiveTab("all")}>
              <Sparkles size={16} /> Todos ({data.results.length})
            </button>
            <button
              className={
                activeTab === "flights" ? styles.tabActive : styles.tab
              }
              onClick={() => setActiveTab("flights")}>
              <Plane size={16} /> Voos ({flightsList.length})
            </button>
            <button
              className={
                activeTab === "transport" ? styles.tabActive : styles.tab
              }
              onClick={() => setActiveTab("transport")}>
              <Bus size={16} /> Transporte ({transportList.length})
            </button>
            <button
              className={activeTab === "hotels" ? styles.tabActive : styles.tab}
              onClick={() => setActiveTab("hotels")}>
              <Building size={16} /> Hospedagens ({hotelsList.length})
            </button>
            <button
              className={activeTab === "tours" ? styles.tabActive : styles.tab}
              onClick={() => setActiveTab("tours")}>
              <Ticket size={16} /> Passeios & Experiências ({toursList.length})
            </button>
            <button
              className={activeTab === "food" ? styles.tabActive : styles.tab}
              onClick={() => setActiveTab("food")}>
              <Utensils size={16} /> Onde comer ({foodList.length})
            </button>
            <button
              className={activeTab === "web" ? styles.tabActive : styles.tab}
              onClick={() => setActiveTab("web")}>
              <Globe size={16} /> Garimpo Livre{" "}
              {isWebDegraded ? "(Ativado)" : `(${webList.length})`}
            </button>
          </div>
        </section>
      )}

      {/* ÁREA DE RESULTADOS */}
      {searching && (
        <div className={styles.loadingArea}>
          <div className={styles.spinner} />
          <p>Consultando voos, passeios, hospedagens e opções terrestres...</p>
        </div>
      )}

      {data && !searching && (
        <div className={styles.resultsArea}>
          {/* 1. SEÇÃO VOOS */}
          {(activeTab === "all" || activeTab === "flights") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Plane className={styles.sectionIcon} />
                  <h2>Voos & Passagens Aéreas</h2>
                </div>
                <span className={styles.sectionBadge}>
                  Aviasales & Google Voos
                </span>
              </div>

              {/* AVISO CASO NÃO HAJA AEROPORTO */}
              {data.flights.notice && (
                <div className={styles.noticeCard}>
                  <AlertCircle size={20} className={styles.noticeIcon} />
                  <div className={styles.noticeContent}>
                    <p>{data.flights.notice}</p>
                    {data.flights.fallbackUrls?.google && (
                      <a
                        href={data.flights.fallbackUrls.google}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.linkButtonSmall}>
                        <ExternalLink size={14} /> Abrir busca flexível no
                        Google Voos
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* LISTA DE VOOS ENCONTRADOS */}
              {flightsList.length > 0 && (
                <div className={styles.grid}>
                  {flightsList.map((flight, idx) => {
                    const saved = savedUrls.has(flight.id || flight.url || "");
                    const googleUrl = String(
                      (flight.raw as any)?.google_flights_url ||
                        `${GOOGLE_FLIGHTS_URL}?q=Voos+para+${cleanDest}&hl=pt-BR&curr=BRL`,
                    );

                    return (
                      <div key={`${flight.id}-${idx}`} className={styles.card}>
                        <div className={styles.cardHeader}>
                          <span className={styles.sourceTag}>
                            {flight.source}
                          </span>
                          {flight.price && (
                            <span className={styles.priceTag}>
                              {formatBRL(flight.price)}
                            </span>
                          )}
                        </div>
                        <h3 className={styles.cardTitle}>{flight.title}</h3>
                        <p className={styles.cardDesc}>{flight.description}</p>
                        <div className={styles.disclaimerText}>
                          Tarifa garimpada em cache histórico. Preços variam em
                          tempo real.
                        </div>
                        <div className={styles.cardActions}>
                          <a
                            href={googleUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnPrimary}>
                            <ExternalLink size={15} />
                            <span>Pesquise em Google Voos</span>
                          </a>
                          <a
                            href={flight.url || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnSecondary}>
                            <span>Pesquise em Aviasales</span>
                          </a>
                          <button
                            type="button"
                            className={saved ? styles.savedBtn : styles.saveBtn}
                            onClick={() => saveToPackage(flight)}
                            disabled={saved}>
                            <BookmarkPlus size={16} />
                            <span>{getSaveLabel(saved)}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2. SEÇÃO ROTAS TERRESTRES & ÔNIBUS */}
          {(activeTab === "all" || activeTab === "transport") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Bus className={styles.sectionIcon} />
                  <h2>Ônibus, Aluguel de Carros & Rotas Terrestres</h2>
                </div>
                <span className={styles.sectionBadge}>Conexões Integradas</span>
              </div>

              <div className={styles.grid}>
                {transportList.map((item) => {
                  const saved = savedUrls.has(item.id || item.url || "");
                  const isRome2Rio = item.source === "Rome2Rio";
                  const partnerLinks = (item.raw as any)?.partnerLinks as
                    | { name: string; url: string }[]
                    | undefined;

                  return (
                    <div
                      key={item.id}
                      className={
                        isRome2Rio
                          ? `${styles.card} ${styles.highlightCard}`
                          : styles.card
                      }>
                      <div className={styles.cardHeader}>
                        <span className={styles.sourceTag}>{item.source}</span>
                        {isRome2Rio && (
                          <span className={styles.badgePromo}>Recomendado</span>
                        )}
                      </div>
                      <h3 className={styles.cardTitle}>{item.title}</h3>
                      <p className={styles.cardDesc}>{item.description}</p>
                      <div className={styles.cardActions}>
                        {partnerLinks && partnerLinks.length > 0 ? (
                          <div
                            className={styles.aggregatorsRow}
                            style={{ width: "100%", marginBottom: "0.25rem" }}>
                            {partnerLinks.map((p) => (
                              <a
                                key={p.name}
                                href={p.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.actionBtnPrimary}
                                style={{
                                  flex: "1 1 auto",
                                  minWidth: "110px",
                                  justifyContent: "center",
                                }}>
                                <ExternalLink size={14} />
                                <span>{p.name}</span>
                              </a>
                            ))}
                          </div>
                        ) : (
                          <a
                            href={item.url || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnPrimary}>
                            <ExternalLink size={15} />
                            <span>
                              {isRome2Rio
                                ? "Ver Rotas no Rome2Rio"
                                : `Acessar ${item.source}`}
                            </span>
                          </a>
                        )}
                        <button
                          type="button"
                          className={saved ? styles.savedBtn : styles.saveBtn}
                          onClick={() => saveToPackage(item)}
                          disabled={saved}>
                          <BookmarkPlus size={16} />
                          <span>{getSaveLabel(saved)}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. SEÇÃO HOSPEDAGENS */}
          {(activeTab === "all" || activeTab === "hotels") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Building className={styles.sectionIcon} />
                  <h2>Hospedagens & Pousadas</h2>
                </div>
                <span className={styles.sectionBadge}>
                  Booking.com & Geoapify
                </span>
              </div>

              {/* CARD DESTAQUE DO BOOKING */}
              <div className={styles.partnerBanner}>
                <div className={styles.partnerBannerInfo}>
                  <h3>Pesquisar Todas as Hospedagens em {cleanDest}</h3>
                  <p>
                    Veja opções de pousadas, hotéis e chalés com notas reais e
                    cancelamento grátis no Booking.
                  </p>
                </div>
                <a
                  href={`${BOOKING_SEARCH_URL}?ss=${encodeURIComponent(cleanDest)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.bannerBtn}>
                  <ExternalLink size={16} />
                  <span>Abrir Booking.com</span>
                </a>
              </div>

              <div className={styles.grid}>
                {hotelsList.map((hotel) => {
                  const saved = savedUrls.has(hotel.id || hotel.url || "");
                  return (
                    <div key={hotel.id} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <span className={styles.sourceTag}>
                          Encontrado em OpenStreetMap
                        </span>
                      </div>
                      <h3 className={styles.cardTitle}>{hotel.title}</h3>
                      <p className={styles.cardDesc}>{hotel.description}</p>
                      <div className={styles.cardActions}>
                        <a
                          href={hotel.url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.actionBtnPrimary}>
                          <ExternalLink size={15} />
                          <span>Ver no Booking</span>
                        </a>
                        {(hotel.raw as any)?.map_url && (
                          <a
                            href={String((hotel.raw as any).map_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnSecondary}>
                            <MapPin size={15} />
                            <span>Mapa</span>
                          </a>
                        )}
                        <button
                          type="button"
                          className={saved ? styles.savedBtn : styles.saveBtn}
                          onClick={() => saveToPackage(hotel)}
                          disabled={saved}>
                          <BookmarkPlus size={16} />
                          <span>{getSaveLabel(saved)}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4. SEÇÃO PASSEIOS & EXPERIÊNCIAS */}
          {(activeTab === "all" || activeTab === "tours") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Ticket className={styles.sectionIcon} />
                  <h2>Passeios, Ingressos & Atrações</h2>
                </div>
                <span className={styles.sectionBadge}>
                  Cultura e natureza até 30 km do centro
                </span>
              </div>

              {/* AGREGADORES EM DESTAQUE */}
              <div className={styles.aggregatorsBox}>
                <span className={styles.aggregatorsTitle}>
                  Garimpar Passeios & Experiências nos Agregadores:
                </span>
                <div className={styles.aggregatorsRow}>
                  <a
                    href={`${GETYOURGUIDE_SEARCH_URL}?q=${encodeURIComponent(cleanDest)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> GetYourGuide
                  </a>
                  <a
                    href={`${CIVITATIS_SEARCH_URL}?q=${encodeURIComponent(cleanDest)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Civitatis
                  </a>
                  <a
                    href={`${TRIPADVISOR_SEARCH_URL}?q=${encodeURIComponent("passeios em " + cleanDest)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Tripadvisor
                  </a>
                  <a
                    href={`${VIATOR_SEARCH_URL}?text=${encodeURIComponent(cleanDest)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Viator
                  </a>
                </div>
              </div>

              {data.tours.notice && (
                <div className={styles.noticeCard}>
                  <AlertCircle size={20} className={styles.noticeIcon} />
                  <p>{data.tours.notice}</p>
                </div>
              )}

              <div className={styles.grid}>
                {toursList.slice(0, toursVisible).map((tour) => {
                  const saved = isSaved(tour);
                  return (
                    <div key={tour.id} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <span className={styles.sourceTag}>{tour.source}</span>
                      </div>
                      <h3 className={styles.cardTitle}>{tour.title}</h3>
                      <p className={styles.cardDesc}>{tour.description}</p>
                      <div className={styles.cardActions}>
                        <a
                          href={tour.url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.actionBtnPrimary}>
                          <ExternalLink size={15} />
                          <span>Buscar Ingressos</span>
                        </a>
                        {(tour.raw as any)?.map_url && (
                          <a
                            href={String((tour.raw as any).map_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnSecondary}>
                            <MapPin size={15} />
                            <span>Mapa</span>
                          </a>
                        )}
                        <button
                          type="button"
                          className={saved ? styles.savedBtn : styles.saveBtn}
                          onClick={() => saveToPackage(tour)}
                          disabled={saved}>
                          <BookmarkPlus size={16} />
                          <span>{getSaveLabel(saved)}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Etapa 2c: mostra 15 e abre de 10 em 10 */}
              {toursList.length > toursVisible && (
                <div className={styles.showMoreRow}>
                  <button
                    type="button"
                    className={styles.showMoreBtn}
                    onClick={() => setToursVisible((v) => v + PAGE_STEP)}>
                    <ChevronDown size={16} /> Mostrar mais resultados (
                    {toursList.length - toursVisible} restantes)
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Etapa 2c: SEÇÃO ONDE COMER (restaurantes e cafés) */}
          {(activeTab === "all" || activeTab === "food") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Utensils className={styles.sectionIcon} />
                  <h2>Onde comer</h2>
                </div>
                <span className={styles.sectionBadge}>
                  Restaurantes & cafés • Geoapify
                </span>
              </div>

              <div className={styles.aggregatorsBox}>
                <span className={styles.aggregatorsTitle}>
                  Mais restaurantes em {cleanDest}:
                </span>
                <div className={styles.aggregatorsRow}>
                  <a
                    href={
                      data.food?.fallbackUrls?.tripadvisor ||
                      `${TRIPADVISOR_SEARCH_URL}?q=${encodeURIComponent("restaurantes " + cleanDest)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Tripadvisor
                  </a>
                  <a
                    href={
                      data.food?.fallbackUrls?.googleMaps ||
                      `${GOOGLE_MAPS_SEARCH_URL}?api=1&query=${encodeURIComponent("restaurantes em " + cleanDest)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Google Maps
                  </a>
                </div>
              </div>

              {data.food?.notice && (
                <div className={styles.noticeCard}>
                  <AlertCircle size={20} className={styles.noticeIcon} />
                  <p>{data.food.notice}</p>
                </div>
              )}
              {!data.food?.notice && foodList.length === 0 && (
                <div className={styles.noticeCard}>
                  <AlertCircle size={20} className={styles.noticeIcon} />
                  <p>
                    Nenhum restaurante mapeado perto do centro de {cleanDest}.
                    Use os links acima.
                  </p>
                </div>
              )}

              <div className={styles.grid}>
                {foodList.slice(0, foodVisible).map((place) => {
                  const saved = isSaved(place);
                  const raw = (place.raw || {}) as Record<string, unknown>;
                  const cats = Array.isArray(raw.categories)
                    ? (raw.categories as string[])
                    : [];
                  const isCafe = cats.some((c) => c.startsWith("catering.cafe"));
                  const mapUrl =
                    typeof raw.map_url === "string" ? raw.map_url : null;
                  const website =
                    typeof raw.website === "string" ? raw.website : null;
                  return (
                    <div key={place.id} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <span className={styles.sourceTag}>
                          {isCafe ? "Café" : "Restaurante"}
                        </span>
                      </div>
                      <h3 className={styles.cardTitle}>{place.title}</h3>
                      <p className={styles.cardDesc}>{place.description}</p>
                      <div className={styles.cardActions}>
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnPrimary}>
                            <MapPin size={15} />
                            <span>Mapa</span>
                          </a>
                        )}
                        {website && (
                          <a
                            href={website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnSecondary}>
                            <ExternalLink size={15} />
                            <span>Site</span>
                          </a>
                        )}
                        <button
                          type="button"
                          className={saved ? styles.savedBtn : styles.saveBtn}
                          onClick={() => saveToPackage(place)}
                          disabled={saved}>
                          <BookmarkPlus size={16} />
                          <span>{getSaveLabel(saved)}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {foodList.length > foodVisible && (
                <div className={styles.showMoreRow}>
                  <button
                    type="button"
                    className={styles.showMoreBtn}
                    onClick={() => setFoodVisible((v) => v + PAGE_STEP)}>
                    <ChevronDown size={16} /> Mostrar mais resultados (
                    {foodList.length - foodVisible} restantes)
                  </button>
                </div>
              )}
            </section>
          )}

          {/* 5. SEÇÃO GARIMPO LIVRE NA WEB (Brave Search / Fallback) */}
          {(activeTab === "all" || activeTab === "web") && (
            <section className={styles.sectionBlock}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <Globe className={styles.sectionIcon} />
                  <h2>Guias de Viagem & Garimpo na Web</h2>
                </div>
                <span className={styles.sectionBadge}>
                  Wikivoyage + buscas externas
                </span>
              </div>

              {/* A busca externa é exibida sempre, abaixo dos guias do Wikivoyage. */}
              {webNotice && webList.length === 0 && (
                <div className={styles.noticeCard}>
                  <p>{webNotice}</p>
                </div>
              )}

              {webList.length > 0 && (
                <div className={styles.grid}>
                  {webList.map((webItem) => {
                    const saved = savedUrls.has(
                      webItem.id || webItem.url || "",
                    );
                    const thumbUrl = (webItem.raw as any)?.imageUrl as
                      | string
                      | null
                      | undefined;
                    return (
                      <div key={webItem.id} className={styles.card}>
                        <div>
                          {thumbUrl && (
                            <img
                              src={thumbUrl}
                              alt={webItem.title}
                              className={styles.cardThumb}
                              loading="lazy"
                            />
                          )}
                          <div className={styles.cardHeader}>
                            <span className={styles.sourceTag}>
                              {webItem.source}
                            </span>
                          </div>
                          <h3 className={styles.cardTitle}>{webItem.title}</h3>
                          <p className={styles.cardDesc}>
                            {webItem.description}
                          </p>
                        </div>
                        <div className={styles.cardActions}>
                          <a
                            href={webItem.url || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnPrimary}>
                            <ExternalLink size={15} />
                            <span>Ler guia completo</span>
                          </a>
                          <button
                            type="button"
                            className={saved ? styles.savedBtn : styles.saveBtn}
                            onClick={() => saveToPackage(webItem)}
                            disabled={saved}>
                            <BookmarkPlus size={16} />
                            <span>{getSaveLabel(saved)}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className={styles.aggregatorsBox}>
                <span className={styles.aggregatorsTitle}>
                  Mais formas de pesquisar sobre {fullDestinationForSearch}:
                </span>
                <div className={styles.aggregatorsRow}>
                  <a
                    href={
                      webFallback?.google ||
                      `${GOOGLE_SEARCH_URL}?q=${encodeURIComponent(`o que fazer em ${fullDestinationForSearch} dicas turismo roteiro`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> 🔍 Pesquisar atrações no Google
                  </a>
                  <a
                    href={
                      webFallback?.brave ||
                      `${BRAVE_SEARCH_URL}?q=${encodeURIComponent(`o que fazer em ${fullDestinationForSearch} dicas turismo roteiro`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> Pesquisar no Brave
                  </a>
                  <a
                    href={
                      webFallback?.duckduckgo ||
                      `${DUCKDUCKGO_SEARCH_URL}?q=${encodeURIComponent(`o que fazer em ${fullDestinationForSearch} dicas turismo`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> 🦆 Guias no DuckDuckGo
                  </a>
                  <a
                    href={
                      webFallback?.youtube ||
                      `${YOUTUBE_SEARCH_URL}?search_query=${encodeURIComponent(`roteiro viagem ${fullDestinationForSearch}`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> ▶️ Roteiros e vlogs no YouTube
                  </a>
                  <a
                    href={
                      webFallback?.tripadvisor ||
                      `${TRIPADVISOR_SEARCH_URL}?q=${encodeURIComponent(`atrações ${fullDestinationForSearch}`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.aggregatorBtn}>
                    <ExternalLink size={14} /> 🧭 Avaliações no TripAdvisor
                  </a>
                </div>
              </div>

              <div
                className={styles.degradedBanner}
                style={{ marginTop: "1rem" }}>
                <form onSubmit={handleManualSave} className={styles.manualForm}>
                  <h4>Guardar um link de viagem no Roteiro {activeTripName}</h4>
                  <div className={styles.manualRow}>
                    <input
                      type="text"
                      placeholder="Título da dica"
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      className={styles.manualInput}
                    />
                    <input
                      type="url"
                      placeholder="Cole o link (https://...)"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      className={styles.manualInputUrl}
                    />
                    <button
                      type="submit"
                      className={styles.manualSaveBtn}
                      disabled={savingManual}>
                      <BookmarkPlus size={16} />
                      <span>
                        {savingManual
                          ? "Salvando..."
                          : `Guardar em ${activeTripName}`}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
              {/* RESULTADOS NORMAIS SE O BRAVE ESTIVER RETORNANDO */}
              {false && webList.length > 0 && !isWebDegraded && (
                <div className={styles.grid}>
                  {webList.map((webItem) => {
                    const saved = savedUrls.has(
                      webItem.id || webItem.url || "",
                    );
                    return (
                      <div key={webItem.id} className={styles.card}>
                        <div>
                          {(webItem.raw as any)?.imageUrl && (
                            <img
                              src={(webItem.raw as any).imageUrl}
                              alt={webItem.title}
                              className={styles.cardThumb}
                              loading="lazy"
                            />
                          )}
                        </div>
                        <div className={styles.cardHeader}>
                          <span className={styles.sourceTag}>
                            {webItem.source}
                          </span>
                        </div>
                        <h3 className={styles.cardTitle}>{webItem.title}</h3>
                        <p className={styles.cardDesc}>{webItem.description}</p>
                        <div className={styles.cardActions}>
                          <a
                            href={webItem.url || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.actionBtnPrimary}>
                            <ExternalLink size={15} />
                            <span>
                              {webItem.source.includes("Wikivoyage")
                                ? "Ler guia completo"
                                : "Abrir artigo"}
                            </span>
                          </a>
                          <button
                            type="button"
                            className={saved ? styles.savedBtn : styles.saveBtn}
                            onClick={() => saveToPackage(webItem)}
                            disabled={saved}>
                            <BookmarkPlus size={16} />
                            <span>{getSaveLabel(saved)}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
