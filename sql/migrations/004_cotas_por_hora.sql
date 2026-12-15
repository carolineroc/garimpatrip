-- =============================================================================
-- 004_cotas_por_hora.sql | Etapa R2a
-- -----------------------------------------------------------------------------
-- O que faz:
--   1. As cotas passam a aceitar limite por hora (a Open-Meteo tem limite por
--      minuto, por hora e por dia).
--   2. Cadastra os limites da Open-Meteo e do Overpass, que o site também usa.
--   3. consume_api_quota passa a entender o período 'hour'.
-- Photon, Wikipedia, Wikivoyage, ExchangeRate-API e o autocompletar da
-- Travelpayouts não publicam limite: são só contados em api_calls.
-- Pode rodar mais de uma vez.
-- =============================================================================
BEGIN;

ALTER TABLE public.api_quota_limits DROP CONSTRAINT IF EXISTS api_quota_limits_period_check;
ALTER TABLE public.api_quota_limits ADD CONSTRAINT api_quota_limits_period_check
  CHECK (period IN ('minute', 'hour', 'day', 'month'));
ALTER TABLE public.api_quota_usage DROP CONSTRAINT IF EXISTS api_quota_usage_period_check;
ALTER TABLE public.api_quota_usage ADD CONSTRAINT api_quota_usage_period_check
  CHECK (period IN ('minute', 'hour', 'day', 'month'));

-- Limites conferidos em 15/12/2026. Se já existirem, não sobrescreve.
INSERT INTO public.api_quota_limits (provider, period, quota_limit, notes) VALUES
  ('open-meteo', 'minute', 600,   'Free (não comercial): 600/min. Na Vercel o IP é compartilhado e pode barrar antes'),
  ('open-meteo', 'hour',   5000,  'Free (não comercial): 5.000/hora'),
  ('open-meteo', 'day',    10000, 'Free (não comercial): 10.000/dia'),
  ('overpass',   'day',    100,   'Servidor público: ~10.000/dia para uso avulso; para app em uso contínuo, dividir por 100')
ON CONFLICT (provider, period) DO NOTHING;

-- O site grava este nome em api_calls; o antigo 'open_meteo' não é mais usado.
DELETE FROM public.api_quota_limits WHERE provider = 'open_meteo';

-- consume_api_quota já usa date_trunc(period, ...), que aceita 'hour'.
-- Nada a mudar na função; a view view_api_quota_now também já serve.

INSERT INTO public.schema_migrations (version, description)
VALUES ('004', 'Cotas por hora + limites da Open-Meteo e do Overpass')
ON CONFLICT (version) DO NOTHING;

COMMIT;
