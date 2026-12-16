-- =============================================================================
-- 006_limpeza_r2.sql | Etapa R2c
-- -----------------------------------------------------------------------------
-- Rode SÓ DEPOIS que a Vercel publicar a R2c (deploy verde) e depois da 005.
-- O que faz:
--   1. Tira do meta_details as chaves que agora têm coluna própria
--      (in_budget, fx_est, fx_fin). Os valores já estão nas colunas desde a 005.
--   2. Aposenta as tabelas antigas: viram _old_<nome> e podem ser apagadas
--      a partir de 15/01/2027 (30 dias), se nada der problema.
--      discoveries (antiga Caixa /box), schedule_items (cronograma antigo, vazia),
--      api_telemetry_events, api_monthly_usage e api_errors_log (trocadas por
--      api_calls e pelas cotas da 002).
--   3. Apaga a função antiga increment_api_quota.
-- Pode rodar mais de uma vez.
-- =============================================================================
BEGIN;

-- 0. trava: sem a 005 os valores ainda não foram copiados para as colunas
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = '005') THEN
    RAISE EXCEPTION 'Rode a migração 005 antes da 006 (nada foi alterado).';
  END IF;
END $$;

-- 1. meta_details sem as chaves de orçamento e câmbio
UPDATE public.package_items
   SET meta_details = meta_details - 'in_budget' - 'fx_est' - 'fx_fin'
 WHERE jsonb_typeof(meta_details) = 'object'
   AND (meta_details ? 'in_budget' OR meta_details ? 'fx_est' OR meta_details ? 'fx_fin');

-- 2. tabelas aposentadas
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['discoveries', 'schedule_items', 'api_telemetry_events',
                           'api_monthly_usage', 'api_errors_log'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND to_regclass('public._old_' || t) IS NULL THEN
      EXECUTE format('ALTER TABLE public.%I RENAME TO %I', t, '_old_' || t);
      EXECUTE format('COMMENT ON TABLE public.%I IS %L', '_old_' || t,
                     'Aposentada na R2c (migração 006). Pode ser apagada a partir de 15/01/2027.');
    END IF;
  END LOOP;
END $$;

-- 3. função antiga do contador (todas as versões)
DO $$
DECLARE
  f TEXT;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'increment_api_quota' LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || f;
  END LOOP;
END $$;

INSERT INTO public.schema_migrations (version, description)
VALUES ('006', 'Tira orçamento e câmbio do meta_details e aposenta as tabelas antigas (_old_)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
