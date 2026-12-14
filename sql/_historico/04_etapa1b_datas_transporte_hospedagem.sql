-- ==============================================================================
-- GarimpaTrip - Etapa 1b: datas de Transporte (Ida/Volta) e Hospedagem
-- Apenas ADICIONA colunas, regra e índice. Não apaga nem altera dados existentes.
-- Pode ser executado mais de uma vez sem problema.
-- ==============================================================================

ALTER TABLE public.package_items
  ADD COLUMN IF NOT EXISTS trip_leg VARCHAR(10),
  ADD COLUMN IF NOT EXISTS start_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS end_at   TIMESTAMP;

COMMENT ON COLUMN public.package_items.trip_leg IS 'ida = viagem até o destino; volta = viagem de retorno; NULL = outro item';
COMMENT ON COLUMN public.package_items.start_at IS 'Transporte: saída (data e hora local). Hospedagem: check-in.';
COMMENT ON COLUMN public.package_items.end_at   IS 'Transporte: chegada (data e hora local). Hospedagem: check-out.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'package_items_trip_leg_check'
  ) THEN
    ALTER TABLE public.package_items
      ADD CONSTRAINT package_items_trip_leg_check
      CHECK (trip_leg IS NULL OR trip_leg IN ('ida', 'volta'));
  END IF;
END $$;

-- Uma única Ida e uma única Volta por viagem
CREATE UNIQUE INDEX IF NOT EXISTS uq_package_items_trip_leg
  ON public.package_items (trip_id, trip_leg)
  WHERE trip_leg IS NOT NULL;
