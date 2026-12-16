-- =============================================================================
-- 005_orcamento_cambio_pelo_site.sql | Etapa R2b
-- -----------------------------------------------------------------------------
-- Rode SÓ DEPOIS que a Vercel publicar a R2b (deploy verde).
-- O que faz:
--   1. Copia uma última vez o checkbox do orçamento e o câmbio do meta_details
--      para as colunas (in_budget, estimated_*, final_*), pelo gatilho da 003.
--   2. Apaga o gatilho e a função temporários da 003: a partir da R2b o site
--      grava direto nas colunas.
-- O meta_details continua com fx_est, fx_fin e in_budget até a R2c, por segurança.
-- Pode rodar mais de uma vez.
-- =============================================================================
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'package_items_sync_money'
               AND tgrelid = 'public.package_items'::regclass) THEN
    -- 1. só os itens em que o meta_details tem algo de orçamento ou câmbio
    UPDATE public.package_items
       SET meta_details = meta_details
     WHERE jsonb_typeof(meta_details) = 'object'
       AND (meta_details ? 'in_budget' OR meta_details ? 'fx_est' OR meta_details ? 'fx_fin');
  END IF;
END $$;

-- 2. o site passa a gravar direto nas colunas
DROP TRIGGER IF EXISTS package_items_sync_money ON public.package_items;
DROP FUNCTION IF EXISTS public.sync_package_item_money();

INSERT INTO public.schema_migrations (version, description)
VALUES ('005', 'Site grava orçamento e câmbio direto nas colunas; sai o gatilho temporário da 003')
ON CONFLICT (version) DO NOTHING;

COMMIT;
