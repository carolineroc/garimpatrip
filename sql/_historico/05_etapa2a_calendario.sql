-- GarimpaTrip - Etapa 2a: base do calendário e endereço dos itens
-- Rode no SQL Editor do Supabase. Só ADICIONA colunas (IF NOT EXISTS: se alguma já
-- existir, nada acontece). A limpeza no fim apaga apenas os itens do cronograma
-- antigo (área 8), que deixa de existir.

-- 1. Endereço e coordenadas de cada item (usados pelo mapa e pelo calendário)
ALTER TABLE public.package_items
  ADD COLUMN IF NOT EXISTS address   TEXT,
  ADD COLUMN IF NOT EXISTS latitude  NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS place_id  TEXT;

COMMENT ON COLUMN public.package_items.address IS 'Endereço do item. Sem endereço, o item não entra no calendário.';

-- 2. Posição no calendário
ALTER TABLE public.package_items
  ADD COLUMN IF NOT EXISTS cal_date         DATE,
  ADD COLUMN IF NOT EXISTS cal_time         TIME,
  ADD COLUMN IF NOT EXISTS cal_duration_min INTEGER,
  ADD COLUMN IF NOT EXISTS cal_order        INTEGER;

COMMENT ON COLUMN public.package_items.cal_date IS 'Calendário: dia em que o item está (NULL = só no card, fora do calendário).';
COMMENT ON COLUMN public.package_items.cal_time IS 'Calendário: horário de início (opcional).';
COMMENT ON COLUMN public.package_items.cal_duration_min IS 'Calendário: duração em minutos (opcional).';
COMMENT ON COLUMN public.package_items.cal_order IS 'Calendário: ordem do item dentro do dia.';

CREATE INDEX IF NOT EXISTS idx_package_items_cal
  ON public.package_items (trip_id, cal_date)
  WHERE cal_date IS NOT NULL;

-- 3. A área 11 (Dicas & Guias) precisa ser aceita pelo banco.
--    O schema original só permitia category_id de 1 a 10.
ALTER TABLE public.package_items DROP CONSTRAINT IF EXISTS package_items_category_id_check;
ALTER TABLE public.package_items
  ADD CONSTRAINT package_items_category_id_check CHECK (category_id BETWEEN 1 AND 11);

-- 4. Cronograma antigo (área 8): a tabela fica, mas sem itens.
DELETE FROM public.schedule_items;
