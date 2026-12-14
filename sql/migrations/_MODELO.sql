-- =============================================================================
-- GarimpaTrip | Migração NNN: <título curto>
-- O que faz: <uma ou duas frases>
-- Pode rodar mais de uma vez sem estragar nada (use IF NOT EXISTS / IF EXISTS).
-- =============================================================================
-- Regras:
--   * Copie este arquivo como NNN_nome_curto.sql (próximo número livre).
--   * Uma mudança por arquivo. Nunca edite uma migração que já rodou:
--     se precisar corrigir, crie a próxima.
--   * Tabela nova sempre com RLS ligado e políticas explícitas.
--   * Não apague tabela de cara: renomeie para _old_<nome> e apague 30 dias depois.
--   * Atualize o sql/README.md (tabelas e lista de migrações).
-- =============================================================================
BEGIN;

-- ... comandos aqui ...

INSERT INTO public.schema_migrations (version, description)
VALUES ('NNN', '<título curto>')
ON CONFLICT (version) DO NOTHING;

COMMIT;
