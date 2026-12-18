"use client";
// Pacote Oficial: as 11 áreas da viagem. Áreas 1–7 e 10–11 guardam itens com custo e status,
// a área 8 é o cronograma diário e a área 9 consolida o orçamento.
// R6: faixa com foto e clima no topo, dados da viagem editáveis aqui, fusos na Área 1 (Calendário)
// e modo resumido (abre primeiro) com o botão "Editar pacote".
// R6d: pacotes de exemplo só para ver (quem não é dona do pacote não edita nada) e
// o botão "Adicionar aos meus roteiros", que copia o exemplo para a conta da pessoa.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/events/client"; // R5
import { RadarPackageWidget } from "@/components/package/RadarPackageWidget";
import { Plus, ArrowLeft, Copy, Eye } from "lucide-react";
import Link from "next/link";
import { sampleItemsCopy, sampleTripCopy } from "@/lib/samples"; // R6d
import { useAuth } from "@/hooks/useAuth";
import { useTrips } from "@/hooks/useTrips";
import { TripPicker } from "@/components/TripPicker";
import { LoginRequired } from "@/components/LoginRequired";
import { PackageItemRow } from "@/components/package/PackageItemRow";
import { AddItemForm } from "@/components/package/AddItemForm"; // Etapa 2b
import { BudgetArea } from "@/components/package/BudgetArea";
import { CurrencyRates } from "@/components/package/CurrencyRates";
import { CALENDAR_CATEGORY_IDS, PACKAGE_AREAS, areaNumber } from "@/lib/categories";
import { summarizeBudget } from "@/lib/budget";
import { formatBRL, formatDate, parseMoney } from "@/lib/format";
import { getTripWindow, hotelsOutsideWindow, nightsWithoutLodging, promptTripDates, tripCountdown, validateDates } from "@/lib/tripDates";
import { isDomesticTrip } from "@/lib/tripScope"; // Etapa 2c4
import { useRates } from "@/hooks/useRates"; // Etapa 3d
import { CurrencySelect } from "@/components/package/MoneyInput"; // Etapa 3d
import { fxColumns, localCurrency, toBRL, tripCurrencies, type MoneyContext } from "@/lib/currency"; // Etapa 3d; R2c
import { ChecklistDocuments } from "@/components/package/ChecklistDocuments"; // Etapa 3b (documentos)
import { isDocItem } from "@/lib/documents"; // Etapa 3b (documentos)
import { calendarConflicts, calendarDays, dayLabel, timeLimits, timeProblemFor } from "@/lib/calendar"; // Etapa 2d / 2d2 / 2g
import { WeekCalendar, type CalendarChange } from "@/components/package/WeekCalendar"; // Etapa 2e
import { AutoOrganizeButton } from "@/components/package/AutoOrganizeButton"; // Etapa 4a
import { DayRouteMap } from "@/components/package/DayRouteMap"; // Etapa 4e
import { applyCopyChanges, copiesOf, isCopyId, metaWithCopies, newCid, originalId, splitCopyId, withCalendarCopies, type CalCopy } from "@/lib/calendarCopies"; // Etapa 4c
import type { CalendarActions } from "@/components/package/CalendarControl";
import { DestinationBanner } from "@/components/package/DestinationBanner"; // R6
import { TimeZones } from "@/components/package/TimeZones"; // R6
import { TripHeaderEditor } from "@/components/package/TripHeaderEditor"; // R6
import { useDestination } from "@/hooks/useDestination"; // R6
import { withFreshSession } from "@/lib/supabase/session"; // R6
import type { PackageItem } from "@/types";
import styles from "@/styles/Package.module.css";

export function PackageClient({ initialTripId, preferSample }: { initialTripId?: string; preferSample?: boolean }) {
  const {
    supabase,
    user,
    loading: authLoading,
    configured,
    signIn,
  } = useAuth();
  const {
    trips,
    selectedTrip,
    selectedId,
    setSelectedId,
    loading: tripsLoading,
    reload: reloadTrips,
    isSampleView,
    samples,
  } = useTrips(supabase, user, initialTripId, { includeSamples: true, preferSample });
  const readOnly = isSampleView; // R6d: exemplo de outra conta
  const [copying, setCopying] = useState(false);
  const [items, setItems] = useState<PackageItem[]>([]);
  const [itemsLoadedFor, setItemsLoadedFor] = useState<string | null>(null); // R6c
  const [error, setError] = useState<string | null>(null);
  const [showRates, setShowRates] = useState(false); // Etapa 2c4
  const [editingTrip, setEditingTrip] = useState(false);
  const { destination, originTz, weather, loading: destLoading } = useDestination(supabase, selectedTrip);
  const [drafts, setDrafts] = useState<
    Record<number, { title: string; cost: string; detail?: string; cur?: string }> // Etapa 3d
  >({});

  // Etapa 3d: moedas do pacote (Real, Dólar e moeda local) e cotações do dia
  // R6: se o catálogo não reconhece o destino, usa a moeda gravada em destinations
  const baseCurrencies = tripCurrencies(selectedTrip);
  const destCurrency =
    localCurrency(selectedTrip) ??
    (destination?.country_code && destination.country_code !== "BR" && destination.currency && destination.currency !== "BRL"
      ? destination.currency
      : null);
  const currencies =
    destCurrency && !baseCurrencies.includes(destCurrency)
      ? Array.from(new Set([...baseCurrencies, "USD", destCurrency]))
      : baseCurrencies;
  const ratesState = useRates(destCurrency ? ["USD", destCurrency] : ["USD"]);
  const money: MoneyContext = { currencies, rates: ratesState.rates };

  // R6d: no exemplo nada é gravado; avisa como fazer para editar
  const blocked = (): boolean => {
    if (!readOnly) return false;
    toast.info("Este é um roteiro de exemplo, só para ver.", {
      id: "sample-readonly",
      duration: 7000,
      description: user
        ? "Clique em \"Adicionar aos meus roteiros\" para ter uma cópia sua e editar à vontade."
        : "Entre com sua conta Google e clique em \"Adicionar aos meus roteiros\" para editar uma cópia.",
    });
    return true;
  };

  // R6d: copia o exemplo aberto para a conta da pessoa (conta no limite de 5 pacotes)
  const copySample = async () => {
    if (!selectedTrip) return;
    if (!user || !supabase) {
      signIn();
      return;
    }
    setCopying(true);
    const { data: created, error: tripErr } = await supabase
      .from("trips")
      .insert(sampleTripCopy(selectedTrip, user.id))
      .select("id")
      .single();
    if (tripErr || !created) {
      setCopying(false);
      toast.error("Não foi possível copiar o exemplo.", {
        duration: 10000,
        description: tripErr?.message.includes("Limite")
          ? "Você já tem 5 pacotes ativos. Exclua ou arquive um em Meus Roteiros para copiar este."
          : tripErr?.message,
      });
      return;
    }
    const rows = sampleItemsCopy(items, created.id);
    const { error: itemsErr } = rows.length ? await supabase.from("package_items").insert(rows) : { error: null };
    setCopying(false);
    if (itemsErr) {
      await supabase.from("trips").delete().eq("id", created.id); // não deixa pacote pela metade
      toast.error("Não foi possível copiar os itens do exemplo.", { description: itemsErr.message, duration: 10000 });
      return;
    }
    trackEvent("trip_created", { destination: selectedTrip.destination_city, source: "exemplo" });
    toast.success("Exemplo copiado para os seus roteiros.", { description: "Agora é seu: edite o que quiser." });
    setSelectedId(created.id);
    await reloadTrips();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const load = useCallback(async () => {
    if (!supabase || !selectedId) {
      setItems([]);
      return;
    }
    // R2c: o cronograma antigo (schedule_items) saiu; o calendário vive em package_items
    // R6: sessão vencida ("JWT expired") -> renova e tenta de novo; em erro, os itens na tela ficam
    const pi = await withFreshSession(supabase, () =>
      supabase.from("package_items").select("*").eq("trip_id", selectedId).order("created_at"),
    );
    if (pi.error) {
      setError(pi.error.message);
      return;
    }
    setError(null);
    setItems((pi.data ?? []) as PackageItem[]);
    setItemsLoadedFor(selectedId); // R6c: avisa que a página já tem o conteúdo para posicionar a rolagem
  }, [supabase, selectedId]);

  // R6c: ao abrir, a página fica no topo (banner com o nome da cidade).
  // Se o link tem âncora (#area-6, vindo dos cards da página inicial), vai direto para aquela área.
  // Espera o pacote carregar, porque antes disso a área ainda não existe na tela.
  const initialScrollDone = useRef(false);
  useEffect(() => {
    if (initialScrollDone.current || tripsLoading) return;
    if (selectedId && itemsLoadedFor !== selectedId) return;
    initialScrollDone.current = true;
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    const hash = window.location.hash.slice(1);
    const timer = window.setTimeout(() => {
      const target = hash.startsWith("area-") ? document.getElementById(hash) : null;
      if (target) target.scrollIntoView({ behavior: "auto", block: "start" });
      else window.scrollTo({ top: 0, behavior: "auto" });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [tripsLoading, selectedId, itemsLoadedFor]);

  // R6: ao trocar de viagem, fecha a edição dos dados da viagem
  useEffect(() => {
    setEditingTrip(false);
  }, [selectedId]);

  useEffect(() => {
    load();
  }, [load]);

  // Etapa 1c2: pergunta sobre as datas do roteiro (só quando muda o embarque)
  const askTripDates = (nextItems: PackageItem[]) => {
    if (!supabase || !selectedTrip || readOnly) return;
    const w = getTripWindow(nextItems);
    promptTripDates(supabase, selectedTrip, w.tripStart, w.tripEnd, reloadTrips);
  };

  const updateItem = async (id: string, patch: Partial<PackageItem>): Promise<boolean> => {
    if (!supabase || blocked()) return false;
    const current = items.find((i) => i.id === id);
    // Etapa 1c3: mudou o embarque de Ida/Volta -> a chegada antiga é apagada
    // (a chegada é informada manualmente pela passagem)
    let clearedArrival = false;
    if (
      current && current.category_id === 1 && current.trip_leg &&
      "start_at" in patch && !("end_at" in patch) && current.end_at &&
      (patch.start_at ?? null) !== (current.start_at ?? null)
    ) {
      patch = { ...patch, end_at: null };
      clearedArrival = true;
    }
    if (current) {
      const problem = validateDates(current, patch, items);
      if (problem) {
        toast.error(problem.title, { description: problem.description, duration: 8000 });
        return false;
      }
    }
    const { error: err } = await supabase
      .from("package_items")
      .update(patch)
      .eq("id", id);
    if (err) {
      // Etapa 1b: o banco só aceita uma Ida e uma Volta por viagem
      if (err.code === "23505" && patch.trip_leg) {
        toast.warning(
          `Esta viagem já tem um trecho de ${patch.trip_leg === "ida" ? "Ida" : "Volta"}.`,
          { description: "Mude o outro trecho para \"Outro trecho\" antes de marcar este." },
        );
        load();
        return false;
      }
      setError(err.message);
      return false;
    }
    const nextItems = items.map((i) => (i.id === id ? { ...i, ...patch } : i));
    setItems(nextItems);
    if (clearedArrival) {
      toast.info("Chegada apagada.", {
        duration: 8000,
        description: "Você mudou o embarque. Informe a nova data e hora de chegada da passagem.",
      });
    }
    // Etapa 1c3: hospedagem salva com a chegada da Ida em branco -> só um alerta
    if (current?.category_id === 2 && ("start_at" in patch || "end_at" in patch)) {
      const ida = nextItems.find((i) => i.category_id === 1 && i.trip_leg === "ida");
      if (ida?.start_at && !ida.end_at) {
        toast.warning("Chegada da Ida em branco.", {
          duration: 8000,
          description: "A hospedagem foi salva. Informe a chegada no Transporte Principal para conferirmos o check-in.",
        });
      }
    }

    const touchedLeg =
      current?.category_id === 1 &&
      ("start_at" in patch || "end_at" in patch || "trip_leg" in patch);
    if (touchedLeg) {
      const outside = hotelsOutsideWindow(nextItems);
      if (outside.length > 0) {
        toast.warning("Hospedagem fora do período da viagem.", {
          duration: 10000,
          description: `${outside.map((h) => h.title).join(", ")}: ajuste o check-in e o check-out.`,
        });
      }
      if ("start_at" in patch || "trip_leg" in patch) askTripDates(nextItems);
    }
    return true;
  };

  const deleteItem = async (id: string) => {
    if (!supabase || blocked()) return;
    const { error: err } = await supabase
      .from("package_items")
      .delete()
      .eq("id", id);
    if (err) return setError(err.message);
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const addItem = async (categoryId: number) => {
    const draft = drafts[categoryId];
    if (!supabase || !selectedId || !draft?.title.trim() || blocked()) return;
    // Etapa 3d: Câmbio (7) guarda lembrete sem valor; nas outras áreas o valor pode vir em outra moeda
    const isNote = categoryId === 7;
    const conv = isNote ? { brl: 0, fx: null } : toBRL(parseMoney(draft.cost), draft.cur ?? "BRL", money.rates);
    if ("error" in conv) {
      toast.error("Não deu para converter o valor.", { description: conv.error, duration: 8000 });
      return;
    }
    const { data, error: err } = await supabase
      .from("package_items")
      .insert({
        trip_id: selectedId,
        category_id: categoryId,
        title: draft.title.trim().slice(0, 200),
        estimated_cost: conv.brl ?? 0,
        ...(isNote ? { notes: draft.detail?.trim() || null, in_budget: false, meta_details: { note: true } } : {}),
        ...(conv.fx ? fxColumns("est", conv.fx) : {}), // R2c: valor original só nas colunas
      })
      .select("*")
      .single();
    if (err) return setError(err.message);
    setItems((prev) => [...prev, data as PackageItem]);
    trackEvent("package_item_added", { source: "meu_pacote", category_id: categoryId, count: 1 }); // R5
    setDrafts((prev) => ({ ...prev, [categoryId]: { title: "", cost: "", cur: prev[categoryId]?.cur } })); // Etapa 3d
  };

  // Etapa 3b (documentos): linha de documento do Checklist (sem valor, sem endereço)
  const addDocItem = async (payload: Partial<PackageItem>): Promise<boolean> => {
    if (!supabase || !selectedId || blocked()) return false;
    const { data, error: err } = await supabase
      .from("package_items")
      .insert({ estimated_cost: 0, ...payload, trip_id: selectedId, category_id: 10 })
      .select("*")
      .single();
    if (err) {
      toast.error("Não foi possível salvar o documento.", { description: err.message, duration: 8000 });
      return false;
    }
    setItems((prev) => [...prev, data as PackageItem]);
    trackEvent("package_item_added", { source: "meu_pacote", category_id: 10, count: 1 }); // R5
    return true;
  };

  // Etapa 2b: novo item com detalhes (nome, endereço, link, preço, observação)
  const addDetailedItem = async (categoryId: number, payload: Partial<PackageItem>): Promise<boolean> => {
    if (!supabase || !selectedId || blocked()) return false;
    const { data, error: err } = await supabase
      .from("package_items")
      .insert({ ...payload, trip_id: selectedId, category_id: categoryId })
      .select("*")
      .single();
    if (err) {
      toast.error("Não foi possível salvar o item.", { description: err.message, duration: 8000 });
      return false;
    }
    setItems((prev) => [...prev, data as PackageItem]);
    trackEvent("package_item_added", { source: "meu_pacote", category_id: categoryId, count: 1 }); // R5
    if (!payload.address && !(categoryId === 4 && (payload.meta_details as Record<string, unknown> | undefined)?.kind === "passe")) {
      toast.info("Item salvo sem endereço.", {
        duration: 6000,
        description: "Ele pode ir ao calendário, mas fica fora da organização automática e do mapa.", // Etapa 4b
      });
    }
    return true;
  };

  // Etapa 2d: inserir no calendário / tirar do calendário (o item nunca é apagado)
  const placeOnCalendar = async (item: PackageItem, date: string, time: string | null): Promise<boolean> => {
    if (blocked()) return false;
    const days = calendarDays(items, selectedTrip);
    if (!days.includes(date)) {
      toast.error("Dia fora do período da viagem.", { description: "Escolha um dia entre a chegada ao destino e a partida do destino." });
      return false;
    }
    // Etapa 2d2: horário antes da chegada ou depois da partida
    const problem = timeProblemFor(timeLimits(items, date), time);
    if (problem) {
      toast.error(`${problem}.`, { description: "Escolha um horário entre a chegada ao destino e a partida do destino." });
      return false;
    }
    const sameDay = String(item.cal_date || "").slice(0, 10) === date;
    const order = sameDay && item.cal_order != null
      ? item.cal_order
      : items.filter((i) => String(i.cal_date || "").slice(0, 10) === date && i.id !== item.id)
          .reduce((max, i) => Math.max(max, i.cal_order ?? 0), 0) + 1;
    const ok = await updateItem(item.id, {
      cal_date: date,
      cal_time: time ? `${time}:00` : null,
      cal_order: order,
    });
    if (ok) toast.success(`${item.title.slice(0, 60)} no calendário: ${dayLabel(date)}${time ? `, ${time}` : ""}.`);
    return ok;
  };

  const removeFromCalendar = async (item: PackageItem): Promise<boolean> => {
    const ok = await updateItem(item.id, { cal_date: null, cal_time: null, cal_order: null, cal_duration_min: null });
    if (ok) toast.info("Saiu do calendário.", { description: `${item.title.slice(0, 60)} continua no card.` });
    return ok;
  };

  // Etapa 2e: grava as mudanças do calendário semanal (arrastar, ordem, horário, duração).
  // Só envia ao banco o que mudou de verdade. Se falhar, desfaz na tela.
  const arrangeCalendar = async (changes: CalendarChange[]): Promise<boolean> => {
    if (!supabase || blocked()) return false;
    const day = (v?: string | null) => (v ? String(v).slice(0, 10) : null);
    const calNow = withCalendarCopies(items); // Etapa 4c: inclui as cópias
    const real = changes.filter((c) => {
      const cur = calNow.find((i) => i.id === c.id);
      if (!cur) return false;
      if (day(cur.cal_date) !== day(c.cal_date)) return true;
      if ((cur.cal_order ?? null) !== (c.cal_order ?? null)) return true;
      if ("cal_time" in c && (cur.cal_time ?? null) !== (c.cal_time ?? null)) return true;
      if ("cal_duration_min" in c && (cur.cal_duration_min ?? null) !== (c.cal_duration_min ?? null)) return true;
      return false;
    });
    if (real.length === 0) return true;
    const before = items;
    // Etapa 4c: cópias são gravadas no meta_details do item original
    const rowChanges = real.filter((c) => !isCopyId(c.id));
    const copyMeta = new Map<string, Record<string, unknown>>();
    applyCopyChanges(items, real.filter((c) => isCopyId(c.id))).forEach((list, pid) => {
      const parent = items.find((i) => i.id === pid);
      if (parent) copyMeta.set(pid, metaWithCopies(parent, list));
    });
    const map = new Map(rowChanges.map((c) => [c.id, c]));
    setItems((prev) => prev.map((i) => {
      const c = map.get(i.id);
      const m = copyMeta.get(i.id);
      if (!c && !m) return i;
      let next = i;
      if (c) {
        const { id: _id, ...patch } = c;
        next = { ...next, ...patch };
      }
      if (m) next = { ...next, meta_details: m };
      return next;
    }));
    const results = await Promise.all([
      ...rowChanges.map(({ id, ...patch }) => supabase.from("package_items").update(patch).eq("id", id)),
      ...Array.from(copyMeta.entries()).map(([id, m]) => supabase.from("package_items").update({ meta_details: m }).eq("id", id)),
    ]);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      setItems(before);
      toast.error("Não foi possível salvar o calendário.", { description: failed.error.message, duration: 8000 });
      load();
      return false;
    }
    return true;
  };

  // Etapa 4c: duplicar o cardzinho no calendário (a cópia não aparece nos cards nem soma no orçamento)
  const duplicateOnCalendar = async (item: PackageItem): Promise<boolean> => {
    if (blocked()) return false;
    const parent = items.find((i) => i.id === originalId(item.id));
    if (!parent) return false;
    const list = copiesOf(parent);
    if (list.length >= 30) {
      toast.warning("Limite de cópias atingido.", { description: "Cada item pode ter até 30 cópias no calendário." });
      return false;
    }
    const date = item.cal_date ? String(item.cal_date).slice(0, 10) : null;
    const order = date
      ? withCalendarCopies(items)
          .filter((i) => String(i.cal_date || "").slice(0, 10) === date)
          .reduce((max, i) => Math.max(max, i.cal_order ?? 0), 0) + 1
      : null;
    const copy: CalCopy = { cid: newCid(), date, order, time: null, dur: item.cal_duration_min ?? null, note: null };
    const ok = await updateItem(parent.id, { meta_details: metaWithCopies(parent, [...list, copy]) });
    if (ok) {
      toast.success("Cópia criada.", {
        duration: 8000,
        description: date
          ? `${parent.title.slice(0, 60)}: a cópia entrou no fim de ${dayLabel(date)}, sem horário. Arraste para outro dia.`
          : `${parent.title.slice(0, 60)}: a cópia está na bandeja. Arraste para um dia.`,
      });
    }
    return ok;
  };

  const deleteCalendarCopy = async (item: PackageItem): Promise<boolean> => {
    const ref = splitCopyId(item.id);
    const parent = ref ? items.find((i) => i.id === ref.parentId) : null;
    if (!ref || !parent) return false;
    const ok = await updateItem(parent.id, { meta_details: metaWithCopies(parent, copiesOf(parent).filter((c) => c.cid !== ref.cid)) });
    if (ok) toast.info("Cópia excluída.", { description: `${parent.title.slice(0, 60)}: o item original continua no card.` });
    return ok;
  };

  // Etapa 4b/4c: frase curta do cardzinho (original ou cópia)
  const saveCalendarNote = (item: PackageItem, text: string): Promise<boolean> => {
    const ref = splitCopyId(item.id);
    if (!ref) return updateItem(item.id, { meta_details: { ...(item.meta_details ?? {}), cal_note: text || null } });
    const parent = items.find((i) => i.id === ref.parentId);
    if (!parent) return Promise.resolve(false);
    const list = copiesOf(parent).map((c) => (c.cid === ref.cid ? { ...c, note: text || null } : c));
    return updateItem(parent.id, { meta_details: metaWithCopies(parent, list) });
  };

  // Etapa 2g: as datas da viagem mudaram -> itens fora do novo período voltam para os cards
  // (o item nunca é apagado). Horário fora da chegada/partida: perde só o horário.
  const reconcilingRef = useRef(false);
  const lastReconcileRef = useRef("");
  useEffect(() => {
    if (!supabase || !selectedId || reconcilingRef.current || readOnly) return; // R6d: exemplo não é gravado
    const ownRows = items.filter((i) => i.trip_id === selectedId);
    const own = withCalendarCopies(ownRows); // Etapa 4c: cópias também voltam para a bandeja
    if (own.length === 0) return;
    const days = calendarDays(own, selectedTrip);
    if (days.length === 0) return; // viagem sem datas: mantém as posições até as datas voltarem
    const { outside, badTime } = calendarConflicts(own, days);
    if (outside.length === 0 && badTime.length === 0) return;
    const signature =
      outside.map((i) => `o${i.id}`).concat(badTime.map((i) => `t${i.id}`)).join(",") +
      `|${days[0]}|${days[days.length - 1]}`;
    if (lastReconcileRef.current === signature) return; // já tentou (não repete se o banco falhar)
    lastReconcileRef.current = signature;
    reconcilingRef.current = true;
    const patches: { id: string; patch: Partial<PackageItem> }[] = [
      ...outside.map((i) => ({ id: i.id, patch: { cal_date: null, cal_time: null, cal_order: null, cal_duration_min: null } })),
      ...badTime.map((i) => ({ id: i.id, patch: { cal_time: null } })),
    ];
    const names = (list: PackageItem[]) => {
      const shown = list.slice(0, 4).map((i) => i.title.slice(0, 40)).join(", ");
      return list.length > 4 ? `${shown} e mais ${list.length - 4}` : shown;
    };
    // Etapa 4c: cópias ficam no meta_details do item original
    const rowPatches = patches.filter((x) => !isCopyId(x.id));
    const copyMeta = new Map<string, Record<string, unknown>>();
    applyCopyChanges(ownRows, patches.filter((x) => isCopyId(x.id)).map(({ id, patch }) => {
      const cur = own.find((i) => i.id === id);
      return "cal_date" in patch
        ? { id, cal_date: null, cal_order: null, cal_time: null, cal_duration_min: null }
        : { id, cal_date: cur?.cal_date ?? null, cal_order: cur?.cal_order ?? null, cal_time: null };
    })).forEach((list, pid) => {
      const parent = ownRows.find((i) => i.id === pid);
      if (parent) copyMeta.set(pid, metaWithCopies(parent, list));
    });
    (async () => {
      const results = await Promise.all([
        ...rowPatches.map(({ id, patch }) => supabase.from("package_items").update(patch).eq("id", id)),
        ...Array.from(copyMeta.entries()).map(([id, m]) => supabase.from("package_items").update({ meta_details: m }).eq("id", id)),
      ]);
      reconcilingRef.current = false;
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        toast.error("Não foi possível ajustar o calendário às novas datas.", { description: failed.error.message, duration: 8000 });
        return;
      }
      const map = new Map(rowPatches.map((x) => [x.id, x.patch]));
      setItems((prev) => prev.map((i) => {
        let next = map.has(i.id) ? { ...i, ...map.get(i.id) } : i;
        if (copyMeta.has(i.id)) next = { ...next, meta_details: copyMeta.get(i.id) };
        return next;
      }));
      if (outside.length > 0) {
        toast.warning(
          outside.length === 1 ? "1 item voltou para os cards." : `${outside.length} itens voltaram para os cards.`,
          {
            duration: 12000,
            description: `As datas da viagem agora são ${dayLabel(days[0])} a ${dayLabel(days[days.length - 1])}. ${names(outside)}: continuam guardados e podem voltar ao calendário.`,
          },
        );
      }
      if (badTime.length > 0) {
        toast.info(
          badTime.length === 1 ? "Horário removido de 1 item." : `Horário removido de ${badTime.length} itens.`,
          {
            duration: 10000,
            description: `${names(badTime)}: o horário ficou antes da chegada ou depois da partida. Continuam no mesmo dia; use o lápis para escolher outro horário.`,
          },
        );
      }
    })();
  }, [items, selectedTrip, selectedId, supabase, readOnly]);

  if (!authLoading && !user && !tripsLoading && !selectedTrip) { // R6d: sem login, mostra o exemplo; sem exemplo, pede login
    return (
      <main className="gt-page">
        <div className="gt-container">
          <h1 className="gt-title">Meu Pacote (editando)</h1>
          <div style={{ marginTop: "1.5rem" }}>
            <LoginRequired configured={configured} onLogin={signIn} />
          </div>
        </div>
      </main>
    );
  }

  const summary = summarizeBudget(
    items,
    Number(selectedTrip?.budget_limit ?? 0),
  );
  // Etapa 1d: contagem regressiva e noites sem hospedagem
  const countdown = tripCountdown(selectedTrip?.start_date, selectedTrip?.end_date);
  const missingNights = nightsWithoutLodging(items);
  // Etapa 2c4: Transporte sempre Ida -> Volta -> outros (por data de saída)
  const legOrder = (i: PackageItem) => (i.trip_leg === "ida" ? 0 : i.trip_leg === "volta" ? 1 : 2);
  const byLegAndDate = (a: PackageItem, b: PackageItem) =>
    legOrder(a) - legOrder(b) || String(a.start_at || "9999").localeCompare(String(b.start_at || "9999"));
  const domestic = isDomesticTrip(selectedTrip);
  // Etapa 2d: dias do calendário (chegada ao destino -> partida do destino)
  const tripDays = calendarDays(items, selectedTrip);
  const calItems = withCalendarCopies(items); // Etapa 4c: itens + cópias (só no calendário)
  const calendarActions: CalendarActions = { days: tripDays, onPlace: placeOnCalendar, onRemove: removeFromCalendar, limits: (d) => timeLimits(items, d) };

  return (
    <main className="gt-page">
      <div className="gt-container">
        {selectedTrip ? (
          <DestinationBanner /* R6b: banner com a foto é o topo da página, com o título dentro */
            name={selectedTrip.destination_city}
            destination={destination}
            weather={weather}
            loading={destLoading}
          />
        ) : (
          <div className={styles.header}>
            <span
              className="gt-badge"
              style={{
                background: "var(--cat-budget-bg)",
                borderColor: "var(--cat-budget-border)",
                color: "var(--cat-budget-text)",
              }}>
              Pacote Oficial
            </span>
            <h1 className="gt-title">
              {readOnly || !user ? "Pacote editando (exemplo)" : "Meu Pacote (editando)"}
            </h1>
            <p className="gt-subtitle">
              Tudo que foi decidido para a viagem, organizado nas 11 áreas, com
              custos, status de reserva e roteiro diário.
            </p>
          </div>
        )}

        <div className={styles.toolbar}>
          <TripPicker
            trips={trips}
            samples={samples}
            selectedId={selectedId}
            onChange={setSelectedId}
            loading={tripsLoading}
          />
        </div>

        {readOnly && selectedTrip && ( /* R6d */
          <div className={styles.sampleBar}>
            <span className={styles.sampleBarText}>
              <Eye size={16} aria-hidden="true" />
              <span>
                <strong>Roteiro de exemplo</strong>, só para ver. Gostou? Copie para os seus roteiros e edite como quiser.
              </span>
            </span>
            <button type="button" className="gt-btn gt-btn-dark gt-btn-sm" onClick={copySample} disabled={copying}>
              <Copy size={14} /> {copying ? "Copiando…" : user ? "Adicionar aos meus roteiros" : "Entrar e adicionar aos meus roteiros"}
            </button>
          </div>
        )}

        {error && (
          <div className="gt-error" style={{ marginBottom: "1rem" }}>
            {error}
          </div>
        )}

        {selectedTrip && (
          <>
            <div className={styles.summary}>
              <div className={styles.summaryItem}>
                <span className={styles.summaryLabel}>Rota</span>
                <strong>
                  {selectedTrip.origin_city} ➔ {selectedTrip.destination_city}
                </strong>
                <span className="gt-muted">
                  {formatDate(selectedTrip.start_date)} a{" "}
                  {formatDate(selectedTrip.end_date)} ·{" "}
                  {selectedTrip.travelers_count} viajante(s)
                </span>
                {countdown && (
                  <span className={styles.countdown}>{countdown}</span>
                )}
                {supabase && !editingTrip && !readOnly && ( /* R6: dados da viagem se editam aqui */
                  <button type="button" className={styles.linkButton} style={{ alignSelf: "flex-start", marginTop: "0.35rem", fontSize: "0.8rem" }} onClick={() => setEditingTrip(true)}>
                    ✏️ Editar nome, datas, viajantes e teto
                  </button>
                )}
              </div>
              <div className={styles.summaryItem}>
                <span className={styles.summaryLabel}>Teto</span>
                <strong>
                  {Number(selectedTrip.budget_limit) > 0
                    ? formatBRL(selectedTrip.budget_limit)
                    : "Sem teto"}
                </strong>
              </div>
              <div className={styles.summaryItem}>
                <span className={styles.summaryLabel}>Total previsto</span>
                <strong className={summary.overBudget ? styles.over : ""}>
                  {formatBRL(summary.projectedTotal)}
                </strong>
                {Number(selectedTrip.budget_limit) > 0 && (
                  <span
                    className={summary.overBudget ? styles.over : "gt-muted"}>
                    {summary.overBudget
                      ? `${formatBRL(-summary.remaining)} acima do teto`
                      : `${formatBRL(summary.remaining)} disponíveis`}
                  </span>
                )}
              </div>
              <div className={styles.summaryItem}>
                <span className={styles.summaryLabel}>Já pago</span>
                <strong className={styles.paid}>
                  {formatBRL(summary.paidTotal)}
                </strong>
              </div>
            </div>

            {editingTrip && supabase && !readOnly && ( /* R6 */
              <TripHeaderEditor
                key={selectedTrip.id}
                supabase={supabase}
                trip={selectedTrip}
                items={items}
                onSaved={reloadTrips}
                onClose={() => setEditingTrip(false)}
              />
            )}

            <fieldset className={styles.sampleFieldset} disabled={readOnly} /* R6d: exemplo sem edição */>
            <div className={styles.areas}>
              {[...PACKAGE_AREAS].sort((a, b) => areaNumber(a.id) - areaNumber(b.id)).map((cat) => { /* Etapa 3a (checkbox) */
                // Etapa 3b (documentos): documentos do Checklist têm bloco próprio
                const areaItems = items.filter((i) => i.category_id === cat.id && !isDocItem(i));
                if (cat.id === 1) areaItems.sort(byLegAndDate); // Etapa 2c4
                const draft = drafts[cat.id] ?? { title: "", cost: "" };
                const wide = cat.id === 8; // Etapa 3a (checkbox): Orçamento ao lado do Checklist
                return (
                  <section
                    key={cat.id}
                    id={`area-${cat.id}`}
                    className={`${styles.area} ${wide ? styles.areaWide : ""}`}
                    style={{ borderTopColor: cat.border }}>
                    <div className={styles.areaHead}>
                      <span
                        className={styles.areaNumber}
                        style={{ background: cat.bg, color: cat.color }}>
                        {areaNumber(cat.id)}
                      </span>
                      <div>
                        <h2 className={styles.areaTitle}>{cat.title}</h2>
                        <p className={styles.areaDesc}>{cat.description}</p>
                      </div>
                      {cat.id !== 7 && cat.id !== 8 && cat.id !== 9 && cat.id !== 10 && areaItems.length > 0 && ( /* Etapa 3d */
                        <span className={styles.areaTotal}>
                          {formatBRL(summary.byCategory[cat.id] ?? 0)}
                        </span>
                      )}
                    </div>
                    {readOnly && ( /* R6d: volta ao card de mesmo número na página inicial */
                      <Link href={`/#home-area-${cat.id}`} className={styles.backHome}>
                        <ArrowLeft size={13} aria-hidden="true" /> Voltar para a página inicial
                      </Link>
                    )}
                    {cat.id === 1 && supabase && selectedTrip && !readOnly && (
                      <RadarPackageWidget
                        supabase={supabase}
                        trip={selectedTrip}
                        items={items}
                        onError={setError}
                      />
                    )}
                    {/* Etapa 2c4: viagem nacional -> câmbio recolhido */}
                    {cat.id === 7 && (!domestic || showRates) && ( /* Etapa 3d */
                      <CurrencyRates rates={ratesState} local={destCurrency} domestic={domestic} placeName={String(selectedTrip.destination_city || "").split(",")[0].trim()} />
                    )}
                    {cat.id === 7 && domestic && (
                      <p className={styles.domesticNote}>
                        Viagem nacional: não precisa de câmbio.{" "}
                        <button type="button" className={styles.linkButton} onClick={() => setShowRates((v) => !v)}>
                          {showRates ? "Esconder cotações" : "Ver cotações"}
                        </button>
                      </p>
                    )}
                    {cat.id === 2 && missingNights > 0 && (
                      <p className={styles.lodgingGap}>
                        {missingNights === 1
                          ? "1 noite sem hospedagem informada"
                          : `${missingNights} noites sem hospedagem informada`}
                      </p>
                    )}
                    {cat.id === 8 && ( /* R6: fusos da origem e do destino */
                      <TimeZones
                        originName={selectedTrip.origin_city}
                        originTz={originTz}
                        destName={destination?.name || selectedTrip.destination_city}
                        destTz={destination?.timezone ?? null}
                      />
                    )}
                    {/* Etapa 2a: o cronograma antigo saiu; o calendário chega na Etapa 2c */}
                    {cat.id === 8 && ( /* Etapa 4a2: organização automática no topo do calendário */
                      <AutoOrganizeButton days={tripDays} items={calItems} limits={(d) => timeLimits(items, d)} onArrange={arrangeCalendar} />
                    )}
                    {cat.id === 8 && <WeekCalendar days={tripDays} items={calItems} limits={(d) => timeLimits(items, d)} onArrange={arrangeCalendar} onNote={saveCalendarNote} onDuplicate={duplicateOnCalendar} onDeleteCopy={deleteCalendarCopy} />}{/* Etapa 4b: frase curta / Etapa 4c: cópias */}
                    {cat.id === 8 && <DayRouteMap days={tripDays} items={calItems} destCity={selectedTrip?.destination_city} />}{/* Etapa 4e: mapa do dia */}
                    {cat.id === 9 && (
                      <BudgetArea
                        summary={summary}
                        budgetLimit={Number(selectedTrip.budget_limit)}
                      />
                    )}

                    {cat.id === 10 && (
                      <ChecklistDocuments
                        items={items.filter(isDocItem)}
                        domestic={domestic}
                        onAdd={addDocItem}
                        onUpdate={updateItem}
                        onDelete={deleteItem}
                      />
                    )}
                    {cat.id !== 8 && cat.id !== 9 && (
                      <>
                        <div className={styles.itemList}>
                          {areaItems.length === 0 && cat.id !== 10 && ( /* Etapa 3c */
                            <p className={styles.empty}>Nenhum item ainda.</p>
                          )}
                          {areaItems.map((it) => (
                            <PackageItemRow
                              key={it.id}
                              item={it}
                              onUpdate={updateItem}
                              onDelete={deleteItem}
                              calendar={CALENDAR_CATEGORY_IDS.includes(cat.id) ? calendarActions : undefined}
                              money={money} /* Etapa 3d */
                            />
                          ))}
                        </div>
                        {/* Etapa 3c: explicação dos dois campos de preço */}
                        {cat.id !== 10 && cat.id !== 7 && areaItems.length > 0 && ( /* Etapa 3d */
                          <p className={styles.costHint}>
                            O <strong>valor final</strong> prevalece. O <strong>previsto</strong> só conta quando o valor final está vazio.
                          </p>
                        )}
                        {cat.id === 10 ? null : CALENDAR_CATEGORY_IDS.includes(cat.id) ? (
                          <AddItemForm
                            categoryId={cat.id}
                            onAdd={(payload) => addDetailedItem(cat.id, payload)}
                            money={money} /* Etapa 3d */
                          />
                        ) : (
                        <form
                          className={styles.addForm}
                          onSubmit={(e) => {
                            e.preventDefault();
                            addItem(cat.id);
                          }}>
                          <input
                            className="gt-input"
                            placeholder={
                              cat.id === 7 /* Etapa 3d */
                                ? "Lembrete (ex.: Troquei R$ 6.000 por US$ 1.000)"
                                : "Novo item"
                            }
                            value={draft.title}
                            maxLength={200}
                            onChange={(e) =>
                              setDrafts((p) => ({
                                ...p,
                                [cat.id]: { ...draft, title: e.target.value },
                              }))
                            }
                          />
                          {cat.id === 7 && ( /* Etapa 3d: lembrete com detalhe, sem valor */
                          <input
                            className="gt-input"
                            placeholder="Detalhe (opcional)"
                            value={draft.detail ?? ""}
                            maxLength={500}
                            onChange={(e) =>
                              setDrafts((p) => ({
                                ...p,
                                [cat.id]: { ...draft, detail: e.target.value },
                              }))
                            }
                          />
                          )}
                          {cat.id !== 10 && cat.id !== 7 && ( /* Etapa 2c2: Checklist sem valor */
                          <input
                            className={`gt-input ${styles.costInput}`}
                            placeholder={`Previsto (${(draft.cur ?? "BRL") === "BRL" ? "R$" : draft.cur})`} /* Etapa 3d */
                            inputMode="decimal"
                            value={draft.cost}
                            onChange={(e) =>
                              setDrafts((p) => ({
                                ...p,
                                [cat.id]: { ...draft, cost: e.target.value },
                              }))
                            }
                          />
                          )}
                          {cat.id !== 7 && ( /* Etapa 3d */
                          <CurrencySelect
                            value={draft.cur ?? "BRL"}
                            currencies={currencies}
                            onChange={(c) => setDrafts((p) => ({ ...p, [cat.id]: { ...draft, cur: c } }))}
                          />
                          )}
                          <button
                            type="submit"
                            className="gt-btn gt-btn-dark gt-btn-sm"
                            aria-label="Adicionar item">
                            <Plus size={14} />
                          </button>
                        </form>
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
            </fieldset>

            {/* Etapa 4e: o mapa consolidado saiu daqui; agora o mapa fica abaixo do calendário (DayRouteMap) */}
          </>
        )}
      </div>
    </main>
  );
}
