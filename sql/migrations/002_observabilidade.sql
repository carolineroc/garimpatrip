-- =============================================================================
-- GarimpaTrip | Migração 002: observabilidade (eventos, robô, chamadas e cotas de API)
-- O que faz:
--   1. pipeline_runs: acerta os nomes das colunas para os que o robô diário já
--      usa (pipeline_name e records_inserted). A tabela está vazia. A partir da
--      próxima execução do robô, as gravações passam a funcionar.
--   2. site_events: acerta as colunas (sai event_name, entram category, url e
--      session_id). A tabela está vazia. Quem grava é só o servidor do site,
--      então sai a regra que deixava o navegador gravar direto.
--   3. api_calls: uma linha por chamada às APIs externas (sucesso, erro, tempo).
--   4. api_quota_limits + api_quota_usage + consume_api_quota(): limite de cada
--      API e contador por minuto, dia ou mês. Bloqueia ao chegar em 90%.
--   5. Views do Looker: passam a respeitar as regras de acesso (security_invoker),
--      o clique em parceiro passa a ser 'affiliate_click' e o Brave passa a ser
--      lido do contador novo.
-- O site ainda não usa as tabelas novas: isso entra na R2. Nada no site muda agora.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

-- -----------------------------------------------------------------------------
-- 1. pipeline_runs (robô diário do GitHub Actions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipeline_runs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_name    TEXT NOT NULL DEFAULT 'daily_radar',
  status           TEXT NOT NULL DEFAULT 'success',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  records_inserted INTEGER NOT NULL DEFAULT 0,
  error_message    TEXT,
  details          JSONB DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'pipeline_runs' AND column_name = 'workflow_name') THEN
    ALTER TABLE public.pipeline_runs RENAME COLUMN workflow_name TO pipeline_name;
  END IF;
END $$;

ALTER TABLE public.pipeline_runs ADD COLUMN IF NOT EXISTS records_inserted INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_created ON public.pipeline_runs (pipeline_name, created_at);

ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin pipeline_runs" ON public.pipeline_runs;
CREATE POLICY "Admin pipeline_runs" ON public.pipeline_runs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 2. site_events (acessos, buscas, cliques em parceiros, login, roteiros)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type    TEXT NOT NULL,              -- page_view, search, affiliate_click, login...
  page_path     TEXT DEFAULT '/',
  destination   TEXT,
  origin        TEXT,
  partner_name  TEXT,                       -- parceiro do clique (Booking, Aviasales...)
  category      TEXT,                       -- área do pacote ou tipo de parceiro
  search_term   TEXT,
  found_results BOOLEAN DEFAULT true,
  url           TEXT,
  country       TEXT DEFAULT 'BR',
  region        TEXT,
  city          TEXT,
  user_id       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id    TEXT,                       -- visita anônima (sem dado pessoal)
  metadata      JSONB DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.site_events DROP COLUMN IF EXISTS event_name;
ALTER TABLE public.site_events ADD COLUMN IF NOT EXISTS category   TEXT;
ALTER TABLE public.site_events ADD COLUMN IF NOT EXISTS url        TEXT;
ALTER TABLE public.site_events ADD COLUMN IF NOT EXISTS session_id TEXT;

CREATE INDEX IF NOT EXISTS idx_site_events_type_date   ON public.site_events (event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_site_events_partner     ON public.site_events (partner_name, created_at);
CREATE INDEX IF NOT EXISTS idx_site_events_destination ON public.site_events (destination);
CREATE INDEX IF NOT EXISTS idx_site_events_created     ON public.site_events (created_at);

ALTER TABLE public.site_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Inserir eventos do site" ON public.site_events;  -- navegador não grava direto
DROP POLICY IF EXISTS "Admin site_events" ON public.site_events;
CREATE POLICY "Admin site_events" ON public.site_events
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 3. api_calls (uma linha por chamada a uma API externa)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_calls (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider         TEXT NOT NULL,           -- opentripmap, travelpayouts, geoapify...
  endpoint         TEXT NOT NULL,           -- caminho chamado, sem a chave
  success          BOOLEAN NOT NULL,
  status_code      INTEGER,
  latency_ms       INTEGER,
  blocked_by_quota BOOLEAN NOT NULL DEFAULT false,  -- não chamou porque bateu 90%
  error_message    TEXT,
  destination      TEXT,
  user_id          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata         JSONB DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_api_calls_provider_date ON public.api_calls (provider, created_at);
CREATE INDEX IF NOT EXISTS idx_api_calls_created       ON public.api_calls (created_at);

ALTER TABLE public.api_calls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin api_calls" ON public.api_calls;
CREATE POLICY "Admin api_calls" ON public.api_calls
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 4. Cotas: limite de cada API e contador por período
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_quota_limits (
  provider    TEXT NOT NULL,
  period      TEXT NOT NULL CHECK (period IN ('minute', 'day', 'month')),
  quota_limit INTEGER NOT NULL CHECK (quota_limit > 0),     -- limite gratuito da API
  block_pct   INTEGER NOT NULL DEFAULT 90 CHECK (block_pct BETWEEN 1 AND 100),
  notes       TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, period)
);

-- Limites gratuitos conferidos em 14/12/2026. Se já existirem, não sobrescreve.
INSERT INTO public.api_quota_limits (provider, period, quota_limit, notes) VALUES
  ('opentripmap',      'day',    5000,   'Plano Free: 5.000/dia, 10/s, uso não comercial'),
  ('travelpayouts',    'minute', 600,    'Aviasales Data API v3 prices_for_dates: 600/min'),
  ('awesomeapi',       'month',  100000, 'Com chave: 100 mil/mês. Sem chave não há limite publicado'),
  ('geoapify',         'day',    3000,   'Plano Free: 3.000 créditos/dia, 5/s'),
  ('openrouteservice', 'day',    2000,   'Plano Standard: Directions 2.000/dia'),
  ('openrouteservice', 'minute', 40,     'Plano Standard: Directions 40/min'),
  ('brave',            'month',  1000,   'Só no computador local (localhost)')
ON CONFLICT (provider, period) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.api_quota_usage (
  provider      TEXT NOT NULL,
  period        TEXT NOT NULL CHECK (period IN ('minute', 'day', 'month')),
  period_start  TIMESTAMPTZ NOT NULL,       -- início do minuto, dia ou mês (UTC)
  request_count INTEGER NOT NULL DEFAULT 0,  -- chamadas liberadas
  blocked_count INTEGER NOT NULL DEFAULT 0,  -- chamadas barradas pelo limite de 90%
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, period, period_start)
);
CREATE INDEX IF NOT EXISTS idx_api_quota_usage_start ON public.api_quota_usage (period_start);

ALTER TABLE public.api_quota_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_quota_usage  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin api_quota_limits" ON public.api_quota_limits;
CREATE POLICY "Admin api_quota_limits" ON public.api_quota_limits
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Admin api_quota_usage" ON public.api_quota_usage;
CREATE POLICY "Admin api_quota_usage" ON public.api_quota_usage
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Antes de cada chamada, o servidor pergunta: "posso chamar?"
-- Responde uma linha por período configurado. Se algum período passaria de 90%,
-- nada é contado como chamada, a tentativa entra em blocked_count e allowed = false.
-- API sem limite cadastrado: allowed = true e period = NULL.
CREATE OR REPLACE FUNCTION public.consume_api_quota(p_provider text, p_count integer DEFAULT 1)
 RETURNS TABLE(allowed boolean, period text, used integer, block_at integer, quota_limit integer)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_ok BOOLEAN := TRUE;
  r RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.api_quota_limits l WHERE l.provider = p_provider) THEN
    RETURN QUERY SELECT TRUE, NULL::text, NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  -- garante a linha do período atual de cada limite
  INSERT INTO public.api_quota_usage (provider, period, period_start)
  SELECT l.provider, l.period, date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    FROM public.api_quota_limits l
   WHERE l.provider = p_provider
  ON CONFLICT DO NOTHING;

  -- trava as linhas e confere se todas cabem
  FOR r IN
    SELECT u.request_count, floor(l.quota_limit * l.block_pct / 100.0)::int AS lim
      FROM public.api_quota_limits l
      JOIN public.api_quota_usage u
        ON u.provider = l.provider AND u.period = l.period
       AND u.period_start = date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
     WHERE l.provider = p_provider
       FOR UPDATE OF u
  LOOP
    IF r.request_count + p_count > r.lim THEN v_ok := FALSE; END IF;
  END LOOP;

  UPDATE public.api_quota_usage u
     SET request_count = u.request_count + CASE WHEN v_ok THEN p_count ELSE 0 END,
         blocked_count = u.blocked_count + CASE WHEN v_ok THEN 0 ELSE 1 END,
         updated_at    = now()
    FROM public.api_quota_limits l
   WHERE l.provider = p_provider AND u.provider = l.provider AND u.period = l.period
     AND u.period_start = date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  RETURN QUERY
    SELECT v_ok, l.period, u.request_count, floor(l.quota_limit * l.block_pct / 100.0)::int, l.quota_limit
      FROM public.api_quota_limits l
      JOIN public.api_quota_usage u
        ON u.provider = l.provider AND u.period = l.period
       AND u.period_start = date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
     WHERE l.provider = p_provider
     ORDER BY l.period;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.consume_api_quota(text, integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.consume_api_quota(text, integer) TO service_role;

-- Painel: uso atual de cada limite (para o Grafana e o Looker)
CREATE OR REPLACE VIEW public.view_api_quota_now AS
SELECT l.provider,
       l.period,
       l.quota_limit,
       floor(l.quota_limit * l.block_pct / 100.0)::int AS block_at,
       COALESCE(u.request_count, 0) AS used,
       COALESCE(u.blocked_count, 0) AS blocked,
       round(100.0 * COALESCE(u.request_count, 0) / l.quota_limit, 1) AS used_pct,
       date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS period_start
  FROM public.api_quota_limits l
  LEFT JOIN public.api_quota_usage u
    ON u.provider = l.provider AND u.period = l.period
   AND u.period_start = date_trunc(l.period, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

-- -----------------------------------------------------------------------------
-- 5. Views do Looker
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.view_looker_clicks_partners AS
SELECT (created_at)::date AS click_date,
       COALESCE(partner_name, 'Outro'::text) AS partner_name,
       COALESCE(destination, 'Não especificado'::text) AS destination,
       COALESCE(origin, 'Não especificado'::text) AS origin,
       (count(*))::integer AS total_clicks
  FROM public.site_events
 WHERE event_type = 'affiliate_click'
 GROUP BY 1, 2, 3, 4;

CREATE OR REPLACE VIEW public.view_looker_searches_ranking AS
SELECT lower(TRIM(BOTH FROM COALESCE(search_term, destination, 'indefinido'::text))) AS search_term,
       found_results,
       (count(*))::integer AS total_searches,
       min(created_at) AS first_searched_at,
       max(created_at) AS last_searched_at
  FROM public.site_events
 WHERE event_type = 'search'
 GROUP BY 1, 2;

CREATE OR REPLACE VIEW public.view_looker_traffic_regions AS
SELECT (created_at)::date AS visit_date,
       COALESCE(country, 'BR'::text) AS country,
       COALESCE(region, 'Desconhecido'::text) AS region,
       COALESCE(city, 'Desconhecida'::text) AS city,
       COALESCE(page_path, '/'::text) AS page_path,
       (count(*))::integer AS total_visits
  FROM public.site_events
 WHERE event_type = 'page_view'
 GROUP BY 1, 2, 3, 4, 5;

CREATE OR REPLACE VIEW public.view_looker_radar_summary AS
SELECT r.route_name, r.origin_iata, r.destination_iata, p.flight_date, p.price,
       COALESCE(p.airline, 'Não informada'::character varying) AS airline,
       p.stops,
       (p.recorded_at)::date AS recorded_date
  FROM public.price_history p
  JOIN public.monitored_routes r ON r.id = p.route_id;

CREATE OR REPLACE VIEW public.view_looker_finops_overview AS
 SELECT 'Perfis Cadastrados'::text AS metric_name,
        (SELECT count(*)::numeric FROM public.profiles) AS current_value,
        1000::numeric AS limit_value,
        'usuários'::text AS unit,
        CASE WHEN (SELECT count(*) FROM public.profiles) >= 900 THEN 'CRITICO'
             WHEN (SELECT count(*) FROM public.profiles) >= 750 THEN 'ALERTA'
             ELSE 'OK' END::text AS status
UNION ALL
 SELECT 'Tamanho do Banco (MB)'::text,
        round(pg_database_size(current_database())::numeric / (1024.0 * 1024.0), 2),
        500::numeric,
        'MB'::text,
        CASE WHEN pg_database_size(current_database())::numeric >= 450.0 * 1024.0 * 1024.0 THEN 'CRITICO'
             WHEN pg_database_size(current_database())::numeric >= 350.0 * 1024.0 * 1024.0 THEN 'ALERTA'
             ELSE 'OK' END::text
UNION ALL
 SELECT 'GitHub Actions Minutos Mês'::text,
        COALESCE(round(sum(pr.duration_seconds)::numeric / 60.0, 1), 0::numeric),
        2000::numeric,
        'minutos'::text,
        CASE WHEN COALESCE(sum(pr.duration_seconds)::numeric / 60.0, 0) >= 1800 THEN 'CRITICO'
             WHEN COALESCE(sum(pr.duration_seconds)::numeric / 60.0, 0) >= 1500 THEN 'ALERTA'
             ELSE 'OK' END::text
   FROM public.pipeline_runs pr
  WHERE pr.created_at >= date_trunc('month', now())
UNION ALL
 SELECT 'Brave Search Mês'::text,
        COALESCE((SELECT q.used::numeric FROM public.view_api_quota_now q
                   WHERE q.provider = 'brave' AND q.period = 'month'), 0::numeric),
        COALESCE((SELECT q.quota_limit::numeric FROM public.view_api_quota_now q
                   WHERE q.provider = 'brave' AND q.period = 'month'), 1000::numeric),
        'chamadas'::text,
        CASE WHEN COALESCE((SELECT q.used_pct FROM public.view_api_quota_now q
                             WHERE q.provider = 'brave' AND q.period = 'month'), 0) >= 90 THEN 'CRITICO'
             ELSE 'OK' END::text
UNION ALL
 SELECT 'Viagens Criadas'::text,
        (SELECT count(*)::numeric FROM public.trips),
        NULL::numeric,
        'viagens'::text,
        'OK'::text;

-- Views respeitam as regras de acesso de quem consulta. Sem isso, a chave pública
-- do site conseguiria ler os totais pelas views, passando por cima do RLS.
ALTER VIEW public.view_api_quota_now           SET (security_invoker = true);
ALTER VIEW public.view_looker_clicks_partners  SET (security_invoker = true);
ALTER VIEW public.view_looker_searches_ranking SET (security_invoker = true);
ALTER VIEW public.view_looker_traffic_regions  SET (security_invoker = true);
ALTER VIEW public.view_looker_radar_summary    SET (security_invoker = true);
ALTER VIEW public.view_looker_finops_overview  SET (security_invoker = true);
REVOKE ALL ON public.view_api_quota_now, public.view_looker_clicks_partners,
              public.view_looker_searches_ranking, public.view_looker_traffic_regions,
              public.view_looker_radar_summary, public.view_looker_finops_overview
  FROM anon, authenticated;

INSERT INTO public.schema_migrations (version, description)
VALUES ('002', 'Observabilidade: site_events, pipeline_runs, api_calls e cotas com bloqueio em 90%')
ON CONFLICT (version) DO NOTHING;

COMMIT;
