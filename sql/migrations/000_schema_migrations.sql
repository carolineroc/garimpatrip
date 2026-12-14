-- =============================================================================
-- GarimpaTrip | Migração 000: controle de migrações
-- Cria a tabela schema_migrations, que registra cada SQL aplicado no banco.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version     TEXT PRIMARY KEY,                 -- '000', '001', '002'...
  description TEXT NOT NULL,                    -- o que a migração faz
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.schema_migrations IS
  'Registro das migrações aplicadas (pasta sql/migrations do projeto).';

-- Só o SQL Editor e o service_role acessam. O site (anon/authenticated) não vê.
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_migrations FROM anon, authenticated;

-- Marco zero: tudo o que existia antes deste controle veio dos SQLs de sql/_historico
INSERT INTO public.schema_migrations (version, description, applied_at)
VALUES ('_historico', 'SQLs antigos aplicados à mão antes do controle (ver sql/_historico)', now())
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.schema_migrations (version, description)
VALUES ('000', 'Cria o controle de migrações (schema_migrations)')
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- Conferência (rode depois, se quiser):
-- SELECT * FROM public.schema_migrations ORDER BY applied_at;
