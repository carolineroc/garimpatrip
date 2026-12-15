-- GarimpaTrip | R1 | Conferência do esquema atual (SÓ LEITURA: não altera nada)
-- Traz a estrutura do banco e quantas linhas cada tabela tem. Não traz dados de usuários.
WITH
cols AS (
  SELECT 'coluna'::text AS tipo, c.table_name::text AS tabela, c.column_name::text AS nome,
         concat_ws(' | ', c.data_type, CASE WHEN c.is_nullable = 'NO' THEN 'NOT NULL' END,
                   'default: ' || c.column_default) AS detalhe,
         c.ordinal_position AS ordem
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
),
cons AS (
  SELECT 'restricao', rel.relname::text, con.conname::text, pg_get_constraintdef(con.oid), 0
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = rel.relnamespace
  WHERE n.nspname = 'public'
),
idx AS (
  SELECT 'indice', tablename::text, indexname::text, indexdef, 0
  FROM pg_indexes WHERE schemaname = 'public'
),
pol AS (
  SELECT 'politica_rls', tablename::text, policyname::text,
         concat_ws(' | ', cmd, 'para: ' || array_to_string(roles, ','),
                   'using: ' || qual, 'check: ' || with_check), 0
  FROM pg_policies WHERE schemaname = 'public'
),
rls AS (
  SELECT 'rls_ligado', c.relname::text, c.relname::text,
         CASE WHEN c.relrowsecurity THEN 'sim' ELSE 'NAO' END, 0
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
),
trg AS (
  SELECT 'gatilho', c.relname::text, t.tgname::text, pg_get_triggerdef(t.oid), 0
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal AND n.nspname IN ('public', 'auth')
),
fn AS (
  SELECT 'funcao', '', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         pg_get_functiondef(p.oid), 0
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
),
vw AS (
  SELECT 'view', viewname::text, viewname::text, definition, 0
  FROM pg_views WHERE schemaname = 'public'
),
cron AS (
  SELECT 'extensao', '', extname::text, extversion::text, 0 FROM pg_extension
),
linhas AS (
  SELECT 'linhas_aprox', relname::text, relname::text, n_live_tup::text, 0
  FROM pg_stat_user_tables WHERE schemaname = 'public'
),
chaves_meta AS (
  SELECT 'chave_meta_details', 'package_items', k,
         count(*)::text || ' itens | tipo: ' || string_agg(DISTINCT jsonb_typeof(pi.meta_details::jsonb -> k), ','), 0
  FROM public.package_items pi, jsonb_object_keys(CASE WHEN jsonb_typeof(pi.meta_details::jsonb) = 'object'
                                            THEN pi.meta_details::jsonb ELSE '{}'::jsonb END) AS k
  GROUP BY k
)
SELECT * FROM cols UNION ALL SELECT * FROM cons UNION ALL SELECT * FROM idx
UNION ALL SELECT * FROM pol UNION ALL SELECT * FROM rls UNION ALL SELECT * FROM trg
UNION ALL SELECT * FROM fn UNION ALL SELECT * FROM vw UNION ALL SELECT * FROM cron
UNION ALL SELECT * FROM linhas UNION ALL SELECT * FROM chaves_meta
ORDER BY 1, 2, 5, 3;
