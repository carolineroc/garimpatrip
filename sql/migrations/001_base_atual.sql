-- =============================================================================
-- GarimpaTrip | Migração 001: base atual do banco + trava das funções de admin
-- O que faz:
--   1. Registra no projeto as tabelas que já existem e estão certas (núcleo do
--      site e Radar), com regras de acesso (RLS), funções e gatilhos, exatamente
--      como estão hoje no Supabase. No banco atual, esta parte não muda nada:
--      tudo usa IF NOT EXISTS / CREATE OR REPLACE com a mesma definição.
--      Num banco vazio, ela recria tudo do zero.
--   2. Segurança: tira das chaves públicas (anon e usuários logados) o direito de
--      chamar as funções de manutenção. Só o robô (service_role) pode chamá-las.
-- Pode rodar mais de uma vez sem estragar nada.
-- Fonte: conferência do esquema de 15/12/2026 (r1_conferencia_esquema.sql).
-- =============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Tabelas do núcleo do site
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id                UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email             TEXT NOT NULL,
  full_name         TEXT,
  avatar_url        TEXT,
  max_active_alerts INTEGER DEFAULT 3,
  max_trips         INTEGER DEFAULT 5,
  last_sign_in_at   TIMESTAMPTZ DEFAULT now(),
  created_at        TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.trips (
  id                UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title             VARCHAR NOT NULL,
  origin_city       VARCHAR NOT NULL,
  origin_iata       VARCHAR,
  destination_city  VARCHAR NOT NULL,
  destination_iata  VARCHAR,
  start_date        DATE,
  end_date          DATE,
  is_flexible_dates BOOLEAN DEFAULT false,
  travelers_count   INTEGER DEFAULT 1 CONSTRAINT trips_travelers_count_check CHECK (travelers_count >= 1 AND travelers_count <= 50),
  budget_limit      NUMERIC DEFAULT 0.00 CONSTRAINT trips_budget_limit_check CHECK (budget_limit >= 0),
  status            VARCHAR DEFAULT 'planejamento'
                    CONSTRAINT trips_status_check CHECK (status IN ('planejamento','reservado','concluido','arquivado')),
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trips_user ON public.trips (user_id);

CREATE TABLE IF NOT EXISTS public.package_items (
  id                UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  trip_id           UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  category_id       INTEGER NOT NULL CONSTRAINT package_items_category_id_check CHECK (category_id >= 1 AND category_id <= 11),
  title             VARCHAR NOT NULL,
  status            VARCHAR DEFAULT 'planejado'
                    CONSTRAINT package_items_status_check CHECK (status IN ('planejado','reservado','pago')),
  estimated_cost    NUMERIC DEFAULT 0.00,
  final_cost        NUMERIC,
  currency          VARCHAR DEFAULT 'BRL',
  booking_reference TEXT,
  external_url      TEXT,
  notes             TEXT,
  meta_details      JSONB DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ DEFAULT now(),
  address           TEXT,
  latitude          NUMERIC,
  longitude         NUMERIC,
  place_id          TEXT,
  trip_leg          VARCHAR CONSTRAINT package_items_trip_leg_check CHECK (trip_leg IS NULL OR trip_leg IN ('ida','volta')),
  start_at          TIMESTAMP,
  end_at            TIMESTAMP,
  cal_date          DATE,
  cal_time          TIME,
  cal_duration_min  INTEGER,
  cal_order         INTEGER
);
CREATE INDEX IF NOT EXISTS idx_package_items_trip     ON public.package_items (trip_id);
CREATE INDEX IF NOT EXISTS idx_package_items_trip_cat ON public.package_items (trip_id, category_id);
CREATE INDEX IF NOT EXISTS idx_package_items_meta     ON public.package_items USING gin (meta_details);
CREATE INDEX IF NOT EXISTS idx_package_items_cal      ON public.package_items (trip_id, cal_date) WHERE cal_date IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_package_items_trip_leg ON public.package_items (trip_id, trip_leg) WHERE trip_leg IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Tabelas do Radar e do robô diário
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dim_calendar (
  date_day              DATE PRIMARY KEY,
  day_of_week           INTEGER NOT NULL,
  month                 INTEGER NOT NULL,
  season_br             VARCHAR NOT NULL,
  is_school_vacation    BOOLEAN DEFAULT false,
  holiday_type          VARCHAR,
  holiday_name          VARCHAR,
  period_classification VARCHAR DEFAULT 'Média Temporada'
);

CREATE TABLE IF NOT EXISTS public.monitored_routes (
  id                UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  origin_iata       VARCHAR NOT NULL,
  destination_iata  VARCHAR NOT NULL,
  route_name        VARCHAR NOT NULL,
  is_base_route     BOOLEAN DEFAULT false,
  is_active         BOOLEAN DEFAULT true,
  subscribers_count INTEGER DEFAULT 1,
  last_checked_at   TIMESTAMPTZ,
  CONSTRAINT monitored_routes_origin_iata_destination_iata_key UNIQUE (origin_iata, destination_iata)
);

CREATE TABLE IF NOT EXISTS public.user_route_alerts (
  id              UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  route_id        UUID NOT NULL REFERENCES public.monitored_routes(id) ON DELETE CASCADE,
  target_price    NUMERIC NOT NULL CONSTRAINT user_route_alerts_target_price_check CHECK (target_price > 0),
  preferred_month DATE,
  is_active       BOOLEAN DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT user_route_alerts_user_id_route_id_key UNIQUE (user_id, route_id)
);

CREATE TABLE IF NOT EXISTS public.price_history (
  id          UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  route_id    UUID NOT NULL REFERENCES public.monitored_routes(id) ON DELETE CASCADE,
  flight_date DATE NOT NULL REFERENCES public.dim_calendar(date_day),
  price       NUMERIC NOT NULL,
  airline     VARCHAR,
  stops       INTEGER DEFAULT 0,
  recorded_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_price_history_route       ON public.price_history (route_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_price_history_flight_date ON public.price_history (flight_date);
CREATE INDEX IF NOT EXISTS idx_price_history_recorded_at ON public.price_history (recorded_at);

CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  currency_pair VARCHAR NOT NULL,
  rate          NUMERIC NOT NULL,
  recorded_at   TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_pair_date ON public.exchange_rates (currency_pair, recorded_at);

-- -----------------------------------------------------------------------------
-- 3. Funções (definições atuais, sem mudança)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger LANGUAGE plpgsql
AS $function$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$function$;

CREATE OR REPLACE FUNCTION public.owns_trip(p_trip_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.trips WHERE id = p_trip_id AND user_id = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_total_users INT;
BEGIN
  -- Trava de segurança para não estourar o limite gratuito
  SELECT COUNT(*) INTO v_total_users FROM public.profiles;
  IF v_total_users >= 1000 THEN
    RAISE EXCEPTION 'O limite de 1.000 contas gratuitas foi atingido temporariamente.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, avatar_url, last_sign_in_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url',
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    last_sign_in_at = NOW();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_my_profile()
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;

  INSERT INTO public.profiles (id, email, full_name, avatar_url, max_trips, max_active_alerts)
  VALUES (
    v_uid,
    COALESCE(v_user.email, ''),
    COALESCE(v_user.raw_user_meta_data->>'full_name', v_user.raw_user_meta_data->>'name', 'Viajante'),
    v_user.raw_user_meta_data->>'avatar_url',
    5,
    3
  )
  ON CONFLICT (id) DO UPDATE SET
    last_sign_in_at = NOW();

  RETURN v_uid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_trip_limit()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_limit INT; v_count INT;
BEGIN
  IF NEW.status = 'arquivado' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'arquivado' THEN RETURN NEW; END IF;
  SELECT COALESCE(max_trips, 5) INTO v_limit FROM public.profiles WHERE id = NEW.user_id;
  SELECT COUNT(*) INTO v_count FROM public.trips
   WHERE user_id = NEW.user_id AND status <> 'arquivado' AND id <> NEW.id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Limite de % viagens ativas atingido. Arquive uma viagem para criar outra.', v_limit
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_alert_limit()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_limit INT; v_count INT;
BEGIN
  IF NOT NEW.is_active THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_active THEN RETURN NEW; END IF;
  SELECT COALESCE(max_active_alerts, 3) INTO v_limit FROM public.profiles WHERE id = NEW.user_id;
  SELECT COUNT(*) INTO v_count FROM public.user_route_alerts
   WHERE user_id = NEW.user_id AND is_active AND id <> NEW.id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Limite de % alertas ativos atingido. Desative um alerta para criar outro.', v_limit
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_route_subscribers(p_route_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.user_route_alerts WHERE route_id = p_route_id AND is_active;
  UPDATE public.monitored_routes
     SET subscribers_count = v_count,
         is_active = is_base_route OR v_count > 0
   WHERE id = p_route_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.alerts_after_change()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.refresh_route_subscribers(COALESCE(NEW.route_id, OLD.route_id));
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_route_alert(p_origin text, p_destination text, p_target_price numeric, p_preferred_month date DEFAULT NULL::date)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid UUID := auth.uid(); v_route UUID; v_alert UUID;
        v_origin TEXT := UPPER(TRIM(p_origin)); v_dest TEXT := UPPER(TRIM(p_destination));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre com sua conta Google para criar alertas.'; END IF;
  IF v_origin !~ '^[A-Z]{3}$' OR v_dest !~ '^[A-Z]{3}$' OR v_origin = v_dest THEN
    RAISE EXCEPTION 'Use códigos IATA válidos e diferentes (ex.: GRU e SSA).';
  END IF;
  IF p_target_price IS NULL OR p_target_price <= 0 OR p_target_price > 100000 THEN
    RAISE EXCEPTION 'Informe um preço-alvo válido.';
  END IF;

  INSERT INTO public.monitored_routes (origin_iata, destination_iata, route_name, is_active, subscribers_count)
  VALUES (v_origin, v_dest, v_origin || ' -> ' || v_dest, TRUE, 0)
  ON CONFLICT (origin_iata, destination_iata) DO UPDATE SET is_active = TRUE
  RETURNING id INTO v_route;

  INSERT INTO public.user_route_alerts (user_id, route_id, target_price, preferred_month, is_active)
  VALUES (v_uid, v_route, p_target_price, p_preferred_month, TRUE)
  ON CONFLICT (user_id, route_id) DO UPDATE
     SET target_price = EXCLUDED.target_price,
         preferred_month = EXCLUDED.preferred_month,
         is_active = TRUE
  RETURNING id INTO v_alert;

  RETURN v_alert;
END;
$function$;

CREATE OR REPLACE FUNCTION public.deactivate_inactive_alerts(p_days integer DEFAULT 60)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_count INT;
BEGIN
  UPDATE public.user_route_alerts a
     SET is_active = FALSE
    FROM public.profiles p
   WHERE p.id = a.user_id AND a.is_active
     AND COALESCE(p.last_sign_in_at, p.created_at) < NOW() - make_interval(days => p_days);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_inactive_accounts(p_days integer DEFAULT 60)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_count INT;
BEGIN
  WITH deleted AS (
    DELETE FROM auth.users
     WHERE id IN (
       SELECT id FROM public.profiles
        WHERE COALESCE(last_sign_in_at, created_at) < NOW() - make_interval(days => p_days)
          AND email NOT ILIKE '%@garimpatrip.com.br'
          AND email NOT ILIKE '%carolaraujo%'
     )
    RETURNING id
  )
  SELECT COUNT(*) INTO v_count FROM deleted;

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_old_prices()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_count INT;
BEGIN
  DELETE FROM public.price_history WHERE recorded_at < NOW() - INTERVAL '2 years';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 4. Gatilhos
-- -----------------------------------------------------------------------------
-- O gatilho do cadastro fica na tabela de login do Supabase (auth.users).
-- Ele só é criado se ainda não existir, para não mexer no que já funciona.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'auth' AND c.relname = 'users' AND t.tgname = 'on_auth_user_created') THEN
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

DROP TRIGGER IF EXISTS trips_touch_updated_at ON public.trips;
CREATE TRIGGER trips_touch_updated_at BEFORE UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trips_enforce_limit ON public.trips;
CREATE TRIGGER trips_enforce_limit BEFORE INSERT OR UPDATE OF status ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.enforce_trip_limit();

DROP TRIGGER IF EXISTS alerts_enforce_limit ON public.user_route_alerts;
CREATE TRIGGER alerts_enforce_limit BEFORE INSERT OR UPDATE OF is_active ON public.user_route_alerts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_alert_limit();

DROP TRIGGER IF EXISTS alerts_refresh_subscribers ON public.user_route_alerts;
CREATE TRIGGER alerts_refresh_subscribers AFTER INSERT OR DELETE OR UPDATE ON public.user_route_alerts
  FOR EACH ROW EXECUTE FUNCTION public.alerts_after_change();

-- -----------------------------------------------------------------------------
-- 5. Regras de acesso (RLS): as mesmas de hoje
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dim_calendar      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitored_routes  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_route_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuários leem seu perfil" ON public.profiles;
CREATE POLICY "Usuários leem seu perfil" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS "Usuários atualizam seu perfil" ON public.profiles;
CREATE POLICY "Usuários atualizam seu perfil" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Usuários acessam apenas suas viagens" ON public.trips;
CREATE POLICY "Usuários acessam apenas suas viagens" ON public.trips
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Usuários acessam apenas itens de suas viagens" ON public.package_items;
CREATE POLICY "Usuários acessam apenas itens de suas viagens" ON public.package_items
  FOR ALL USING (public.owns_trip(trip_id)) WITH CHECK (public.owns_trip(trip_id));

DROP POLICY IF EXISTS "Leitura pública do calendário turístico" ON public.dim_calendar;
CREATE POLICY "Leitura pública do calendário turístico" ON public.dim_calendar
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Leitura pública de rotas monitoradas" ON public.monitored_routes;
CREATE POLICY "Leitura pública de rotas monitoradas" ON public.monitored_routes
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Leitura pública do histórico de preços" ON public.price_history;
CREATE POLICY "Leitura pública do histórico de preços" ON public.price_history
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Leitura pública de câmbio" ON public.exchange_rates;
CREATE POLICY "Leitura pública de câmbio" ON public.exchange_rates
  FOR SELECT USING (true);

-- Alertas: criar só pela função create_route_alert; ler, editar e apagar os próprios
DROP POLICY IF EXISTS "Usuários leem seus alertas" ON public.user_route_alerts;
CREATE POLICY "Usuários leem seus alertas" ON public.user_route_alerts
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Usuários editam seus alertas" ON public.user_route_alerts;
CREATE POLICY "Usuários editam seus alertas" ON public.user_route_alerts
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Usuários apagam seus alertas" ON public.user_route_alerts;
CREATE POLICY "Usuários apagam seus alertas" ON public.user_route_alerts
  FOR DELETE USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 6. Segurança: quem pode chamar cada função pelo site (RPC)
--    As funções de manutenção rodam com poderes de administrador. Sem esta trava,
--    qualquer pessoa com a chave pública do site poderia chamá-las.
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.purge_inactive_accounts(integer)    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.deactivate_inactive_alerts(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purge_old_prices()                  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refresh_route_subscribers(uuid)     FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.purge_inactive_accounts(integer)    TO service_role;
GRANT  EXECUTE ON FUNCTION public.deactivate_inactive_alerts(integer) TO service_role;
GRANT  EXECUTE ON FUNCTION public.purge_old_prices()                  TO service_role;
GRANT  EXECUTE ON FUNCTION public.refresh_route_subscribers(uuid)     TO service_role;

-- Criar alerta e garantir o perfil: só quem está logado
REVOKE EXECUTE ON FUNCTION public.create_route_alert(text, text, numeric, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ensure_my_profile()                           FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.create_route_alert(text, text, numeric, date) TO authenticated, service_role;
GRANT  EXECUTE ON FUNCTION public.ensure_my_profile()                           TO authenticated, service_role;

INSERT INTO public.schema_migrations (version, description)
VALUES ('001', 'Base atual do banco (núcleo e Radar) + trava das funções de manutenção')
ON CONFLICT (version) DO NOTHING;

COMMIT;
