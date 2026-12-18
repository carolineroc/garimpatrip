-- =============================================================================
-- GarimpaTrip | Migração 009: destinos com código do país e página da foto (R6)
-- O que faz: a tabela destinations (criada vazia na 003) ganha duas colunas que o
-- site passa a preencher na R6:
--   * country_code: código do país com 2 letras (ID, BR, US), vindo do GeoNames;
--   * photo_page_url: página da foto no Wikimedia Commons, para o link do crédito
--     (a licença das fotos pede autor, licença e link).
-- Não mexe em dados. Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

ALTER TABLE public.destinations ADD COLUMN IF NOT EXISTS country_code   CHAR(2);
ALTER TABLE public.destinations ADD COLUMN IF NOT EXISTS photo_page_url TEXT;

COMMENT ON COLUMN public.destinations.country_code   IS 'R6: código do país (ISO 3166-1 alfa-2), vindo do GeoNames';
COMMENT ON COLUMN public.destinations.photo_page_url IS 'R6: página da foto no Wikimedia Commons (link do crédito)';

INSERT INTO public.schema_migrations (version, description)
VALUES ('009', 'destinations com country_code e photo_page_url (R6)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
