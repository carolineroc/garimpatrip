-- =============================================================================
-- GarimpaTrip | Migração 007: cotas do GeoNames | Etapa R2d
-- O que faz: cadastra os limites gratuitos do GeoNames, que passa a fazer a
-- busca de destino. 1 busca = 1 crédito. Bloqueia em 90% (900/hora e 9.000/dia).
-- Limites conferidos em 16/12/2026 em https://www.geonames.org/export/
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

INSERT INTO public.api_quota_limits (provider, period, quota_limit, notes) VALUES
  ('geonames', 'hour', 1000,  'Free: 1.000 créditos por hora (busca de destino)'),
  ('geonames', 'day',  10000, 'Free: 10.000 créditos por dia (busca de destino)')
ON CONFLICT (provider, period) DO NOTHING;

INSERT INTO public.schema_migrations (version, description)
VALUES ('007', 'Cotas do GeoNames (busca de destino)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
