-- =============================================================================
-- GarimpaTrip | Migração 011: subidas e descidas a pé (R7b)
-- O que faz: cria walking_segments, onde o servidor guarda cada trecho a pé já
--   verificado na OpenRouteService (distância, tempo, subida, descida, trecho
--   mais inclinado e nível). Um trecho vale para todos os pacotes e é verificado
--   de novo depois de 180 dias. Guarda só coordenadas arredondadas: nada de
--   usuário, pacote ou nome de lugar.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.walking_segments (
  segment_key   TEXT PRIMARY KEY,               -- "lat,lon|lat,lon" com 4 casas (ida)
  distance_m    INTEGER NOT NULL CHECK (distance_m >= 0),
  duration_min  INTEGER NOT NULL CHECK (duration_min >= 0),
  ascent_m      INTEGER NOT NULL CHECK (ascent_m >= 0),
  descent_m     INTEGER NOT NULL CHECK (descent_m >= 0),
  max_up_pct    INTEGER NOT NULL DEFAULT 0 CHECK (max_up_pct >= 0),
  max_down_pct  INTEGER NOT NULL DEFAULT 0 CHECK (max_down_pct >= 0),
  level         TEXT NOT NULL CHECK (level IN ('plano', 'moderado', 'forte')),
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.walking_segments IS
  'R7b: trechos a pé verificados na OpenRouteService (subidas e descidas). Só o servidor (service_role) lê e grava.';

CREATE INDEX IF NOT EXISTS walking_segments_calculated_at_idx
  ON public.walking_segments (calculated_at);

-- RLS ligado e nenhuma política: o navegador não lê nem grava; só o servidor (service_role)
ALTER TABLE public.walking_segments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.walking_segments FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.walking_segments TO service_role;

INSERT INTO public.schema_migrations (version, description)
VALUES ('011', 'Subidas e descidas a pé (walking_segments)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
