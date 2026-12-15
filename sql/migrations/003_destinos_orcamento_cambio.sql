-- =============================================================================
-- GarimpaTrip | Migração 003: destinos + orçamento e câmbio em colunas próprias
-- O que faz:
--   1. destinations: uma linha por destino (país, fuso, moeda, coordenadas e
--      foto). Começa vazia. Quem preenche é o site, na etapa do banner (R6).
--   2. trips.destination_id: liga cada viagem ao seu destino (vazio por enquanto).
--   3. package_items ganha colunas próprias para o checkbox "Somar no orçamento"
--      (in_budget) e para o valor original em moeda estrangeira, com a cotação
--      congelada (estimated_* e final_*). Hoje isso fica escondido no meta_details.
--   4. Um gatilho copia esses valores do meta_details para as colunas a cada
--      gravação. Ele existe só até a R2, quando o site passa a gravar direto
--      nas colunas. Assim as colunas nunca ficam desatualizadas.
--   5. Preenche as colunas com os itens que já existem e apaga o rain_b, resto
--      do Plano B que saiu do site.
-- O meta_details continua igual, porque o site ainda lê de lá.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

-- -----------------------------------------------------------------------------
-- 1. destinations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.destinations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,           -- nome completo, como na busca (ex.: Orlando)
  country          TEXT NOT NULL,           -- como no catálogo de destinos (ex.: Estados Unidos)
  iata             VARCHAR(3),
  latitude         NUMERIC,
  longitude        NUMERIC,
  timezone         TEXT,                    -- IANA, ex.: America/New_York
  currency         CHAR(3),                 -- ISO 4217, ex.: USD
  photo_url        TEXT,
  photo_source     TEXT,                    -- wikivoyage ou wikipedia
  photo_credit     TEXT,                    -- autor e licença da foto
  photo_fetched_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_destinations_name_country
  ON public.destinations (lower(name), lower(country));

DROP TRIGGER IF EXISTS destinations_touch_updated_at ON public.destinations;
CREATE TRIGGER destinations_touch_updated_at BEFORE UPDATE ON public.destinations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura pública de destinos" ON public.destinations;
CREATE POLICY "Leitura pública de destinos" ON public.destinations
  FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin destinations" ON public.destinations;
CREATE POLICY "Admin destinations" ON public.destinations
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 2. trips.destination_id
-- -----------------------------------------------------------------------------
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS destination_id UUID REFERENCES public.destinations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_trips_destination ON public.trips (destination_id);

-- -----------------------------------------------------------------------------
-- 3. package_items: orçamento e câmbio
--    estimated_cost e final_cost continuam SEMPRE em reais (é o que o orçamento soma).
--    As colunas abaixo guardam o valor como a pessoa digitou e a cotação usada.
-- -----------------------------------------------------------------------------
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS in_budget BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS estimated_currency        CHAR(3);
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS estimated_amount_original NUMERIC;
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS estimated_fx_rate         NUMERIC;  -- reais por 1 unidade
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS estimated_fx_date         DATE;     -- dia da cotação congelada

ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS final_currency        CHAR(3);
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS final_amount_original NUMERIC;
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS final_fx_rate         NUMERIC;
ALTER TABLE public.package_items ADD COLUMN IF NOT EXISTS final_fx_date         DATE;

-- -----------------------------------------------------------------------------
-- 4. Gatilho temporário: meta_details -> colunas (sai na R2)
--    Mesmas regras do site (src/lib/budget.ts e src/lib/currency.ts):
--    * in_budget só é falso se estiver gravado como false;
--    * o valor original só vale se valor x cotação ainda bater com o valor em
--      reais (diferença de até 2 centavos).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_package_item_money()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  m   JSONB := CASE WHEN jsonb_typeof(NEW.meta_details) = 'object' THEN NEW.meta_details ELSE '{}'::jsonb END;
  fx  JSONB;
  brl NUMERIC;
  k   TEXT;
  ok  BOOLEAN;
BEGIN
  NEW.in_budget := NOT COALESCE(jsonb_typeof(m -> 'in_budget') = 'boolean' AND (m ->> 'in_budget')::boolean = false, false);

  FOREACH k IN ARRAY ARRAY['est', 'fin'] LOOP
    fx  := m -> ('fx_' || k);
    brl := CASE WHEN k = 'est' THEN NEW.estimated_cost ELSE NEW.final_cost END;
    ok  := COALESCE(jsonb_typeof(fx) = 'object'
           AND jsonb_typeof(fx -> 'currency') = 'string'
           AND jsonb_typeof(fx -> 'amount') = 'number'
           AND jsonb_typeof(fx -> 'rate') = 'number'
           AND brl IS NOT NULL
           AND abs(round((fx ->> 'amount')::numeric * (fx ->> 'rate')::numeric, 2) - brl) <= 0.02, false);

    IF k = 'est' THEN
      NEW.estimated_currency        := CASE WHEN ok THEN left(fx ->> 'currency', 3) END;
      NEW.estimated_amount_original := CASE WHEN ok THEN (fx ->> 'amount')::numeric END;
      NEW.estimated_fx_rate         := CASE WHEN ok THEN (fx ->> 'rate')::numeric END;
      NEW.estimated_fx_date         := CASE WHEN ok AND (fx ->> 'at') ~ '^\d{4}-\d{2}-\d{2}' THEN left(fx ->> 'at', 10)::date END;
    ELSE
      NEW.final_currency        := CASE WHEN ok THEN left(fx ->> 'currency', 3) END;
      NEW.final_amount_original := CASE WHEN ok THEN (fx ->> 'amount')::numeric END;
      NEW.final_fx_rate         := CASE WHEN ok THEN (fx ->> 'rate')::numeric END;
      NEW.final_fx_date         := CASE WHEN ok AND (fx ->> 'at') ~ '^\d{4}-\d{2}-\d{2}' THEN left(fx ->> 'at', 10)::date END;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS package_items_sync_money ON public.package_items;
CREATE TRIGGER package_items_sync_money BEFORE INSERT OR UPDATE ON public.package_items
  FOR EACH ROW EXECUTE FUNCTION public.sync_package_item_money();

-- -----------------------------------------------------------------------------
-- 5. Itens que já existem: tira o rain_b e preenche as colunas (o gatilho faz o resto)
-- -----------------------------------------------------------------------------
UPDATE public.package_items
   SET meta_details = CASE WHEN jsonb_typeof(meta_details) = 'object'
                           THEN meta_details - 'rain_b' ELSE meta_details END;

INSERT INTO public.schema_migrations (version, description)
VALUES ('003', 'destinations, trips.destination_id, in_budget e câmbio em colunas de package_items')
ON CONFLICT (version) DO NOTHING;

COMMIT;
