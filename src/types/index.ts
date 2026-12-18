// Tipos compartilhados entre telas, rotas de API e banco de dados.

export type CategoryId =
  | "flight"
  | "hotel"
  | "transport"
  | "tour"
  | "food"
  | "doc"
  | "money"
  | "schedule"
  | "budget"
  | "checklist"
  | "guides";

export type DiscoveryCategory =
  | "flight"
  | "hotel"
  | "tour"
  | "transport"
  | "doc"
  | "food"
  | "web_idea"
  | "web";
export type SourceType = "api_partner" | "web_result" | "manual";
export type TripStatus =
  | "planejamento"
  | "reservado"
  | "concluido"
  | "arquivado";
export type PackageStatus = "planejado" | "reservado" | "pago";
export type TripLeg = "ida" | "volta";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  max_active_alerts: number;
  max_trips: number;
}

export interface Trip {
  id: string;
  user_id: string;
  title: string;
  origin_city: string;
  origin_iata: string | null;
  destination_city: string;
  destination_iata: string | null;
  start_date: string | null;
  end_date: string | null;
  is_flexible_dates: boolean;
  travelers_count: number;
  budget_limit: number;
  status: TripStatus;
  destination_id?: string | null; // R6: liga a viagem a destinations
  is_sample?: boolean; // R6d: pacote de exemplo (leitura pública)
  created_at: string;
}

/** R6: uma linha da tabela destinations (fuso, moeda, coordenadas e foto do lugar). */
export interface Destination {
  id: string;
  name: string;
  country: string;
  country_code: string | null;
  iata: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  currency: string | null;
  photo_url: string | null;
  photo_source: string | null;
  photo_credit: string | null;
  photo_page_url: string | null;
}

export interface DiscoveryItem {
  id: string;
  trip_id: string;
  user_id: string;
  title: string;
  category: DiscoveryCategory;
  description?: string | null;
  source_type: SourceType;
  external_url?: string | null;
  estimated_price?: number | null;
  currency?: string | null;
  raw_payload?: Record<string, unknown>;
  is_transferred_to_package?: boolean;
  created_at: string;
}

export interface PackageItem {
  id: string;
  trip_id: string;
  category_id: number;
  title: string;
  status: PackageStatus;
  estimated_cost: number | null;
  final_cost: number | null;
  currency: string | null;
  booking_reference: string | null;
  external_url: string | null;
  notes: string | null;
  meta_details?: Record<string, unknown>;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  // Etapa 1b: datas de transporte (ida/volta) e hospedagem
  trip_leg?: TripLeg | null;
  start_at?: string | null;
  end_at?: string | null;
  // Etapa 2a: posição no calendário (cal_date NULL = só no card)
  cal_date?: string | null;
  cal_time?: string | null;
  cal_duration_min?: number | null;
  cal_order?: number | null;
  // R2b: orçamento e câmbio em colunas próprias (antes só no meta_details)
  in_budget?: boolean | null;
  estimated_currency?: string | null;
  estimated_amount_original?: number | null;
  estimated_fx_rate?: number | null;
  estimated_fx_date?: string | null;
  final_currency?: string | null;
  final_amount_original?: number | null;
  final_fx_rate?: number | null;
  final_fx_date?: string | null;
  created_at: string;
}

export interface PackageCategory {
  id: number;
  code: CategoryId;
  title: string;
  description: string;
  badge: string;
}

export interface MonitoredRoute {
  id: string;
  origin_iata: string;
  destination_iata: string;
  route_name: string;
  is_base_route: boolean;
  is_active: boolean;
  subscribers_count: number;
  last_checked_at: string | null;
}

export interface PriceRecord {
  flight_date: string;
  price: number;
  airline: string | null;
  stops: number | null;
  recorded_at: string;
}

export interface CalendarDay {
  date_day: string;
  holiday_name: string | null;
  holiday_type: string | null;
  is_school_vacation: boolean;
  period_classification: string | null;
}

export interface UserAlert {
  id: string;
  route_id: string;
  target_price: number;
  preferred_month: string | null;
  is_active: boolean;
  monitored_routes?: Pick<
    MonitoredRoute,
    "origin_iata" | "destination_iata" | "route_name"
  > | null;
}

/** Resultado padronizado que todas as rotas /api/discover/* devolvem. */
export interface SearchResult {
  id: string;
  category: DiscoveryCategory;
  source_type: SourceType;
  source: string;
  title: string;
  description: string;
  price: number | null;
  currency: string;
  url: string | null;
  raw?: Record<string, unknown>;
}

export interface SearchResponse {
  degraded?: boolean;
  fallbackUrls?: {
    google?: string;
    brave?: string;
    booking?: string;
    rome2rio?: string;
    clickbus?: string;
    deonibus?: string;
    buser?: string;
    getyourguide?: string;
    civitatis?: string;
    tripadvisor?: string;
    viator?: string;
    googleVoos?: string;
    [key: string]: string | undefined;
  };
  results: SearchResult[];
  /** Mensagem amigável quando a chave não está configurada ou a API falhou. */
  notice?: string;
  /** Link opcional para continuar a busca no site do parceiro. */
  moreUrl?: string;
}

export interface WeatherData {
  destination: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitation: number;
  weatherCode: number;
  conditionLabel: string;
  tempMax: number;
  tempMin: number;
  packingTip: string;
}

export interface CitySummary {
  title: string;
  extract: string;
  thumbnailUrl?: string;
  pageUrl?: string;
}
