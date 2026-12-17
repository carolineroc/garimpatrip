-- =============================================================================
-- GarimpaTrip | Migração 008: retenção de eventos e chamadas de API (R3)
-- O que faz:
--   Cria purge_observability(p_days), que o robô do BigQuery chama todo dia,
--   só DEPOIS de copiar tudo para o BigQuery. Ela apaga do Supabase:
--     * site_events e api_calls com mais de p_days dias (padrão 30);
--     * contadores de cota por minuto com mais de 2 dias;
--     * contadores de cota por hora e por dia com mais de p_days dias.
--   Os contadores por mês nunca são apagados. O histórico completo fica no BigQuery.
--   Nunca apaga menos de 7 dias, mesmo que alguém peça.
-- Só o robô e o servidor (service_role) podem chamar.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.purge_observability(p_days integer DEFAULT 30)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_days   INT := GREATEST(COALESCE(p_days, 30), 7);
  v_limite TIMESTAMPTZ := now() - make_interval(days => v_days);
  v_events INT; v_calls INT; v_min INT; v_hd INT;
BEGIN
  DELETE FROM public.site_events WHERE created_at < v_limite;
  GET DIAGNOSTICS v_events = ROW_COUNT;

  DELETE FROM public.api_calls WHERE created_at < v_limite;
  GET DIAGNOSTICS v_calls = ROW_COUNT;

  DELETE FROM public.api_quota_usage
   WHERE period = 'minute' AND period_start < now() - INTERVAL '2 days';
  GET DIAGNOSTICS v_min = ROW_COUNT;

  DELETE FROM public.api_quota_usage
   WHERE period IN ('hour', 'day') AND period_start < v_limite;
  GET DIAGNOSTICS v_hd = ROW_COUNT;

  RETURN jsonb_build_object('dias', v_days, 'site_events', v_events, 'api_calls', v_calls,
                            'cotas_minuto', v_min, 'cotas_hora_dia', v_hd);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.purge_observability(integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.purge_observability(integer) TO service_role;

-- O robô do BigQuery lê as cotas por período e data
CREATE INDEX IF NOT EXISTS idx_api_quota_usage_period ON public.api_quota_usage (period, period_start);

INSERT INTO public.schema_migrations (version, description)
VALUES ('008', 'Retenção de 30 dias para eventos e chamadas de API (purge_observability)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
