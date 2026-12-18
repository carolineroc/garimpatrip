-- =============================================================================
-- GarimpaTrip | Migração 010: pacotes de exemplo, administradora e contas inativas (R6d)
-- O que faz:
--   1. profiles.is_admin: marca a conta da dona do site. Só o servidor/robô
--      (service_role) ou o SQL Editor mudam is_admin, max_trips e max_active_alerts;
--      o navegador não consegue mais aumentar o próprio limite.
--   2. trips.is_sample: pacote publicado como exemplo. Só administradora publica.
--      Qualquer pessoa (logada ou não) LÊ os exemplos e os itens deles; ninguém
--      além da dona consegue alterar.
--   3. Limite de 5 pacotes: não vale para a administradora. Cópias de exemplos
--      feitas por usuários contam normalmente (são pacotes do usuário).
--   4. touch_my_activity(): o site avisa, uma vez por dia, que a pessoa usou o site.
--      Assim quem continua logado não é tratado como conta parada.
--   5. purge_inactive_accounts: passa a poupar também contas de administradora.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

-- 1. Administradora -----------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.profiles.is_admin IS 'R6d: dona do site (publica exemplos, sem limite de pacotes)';

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT is_admin FROM public.profiles WHERE id = auth.uid()), false);
$function$;

-- O navegador não muda is_admin nem os limites (nem ao criar o perfil)
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW; -- SQL Editor, robô e servidor (service_role) podem tudo
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
    NEW.max_trips := 5;
    NEW.max_active_alerts := 3;
  ELSE
    NEW.is_admin := OLD.is_admin;
    NEW.max_trips := OLD.max_trips;
    NEW.max_active_alerts := OLD.max_active_alerts;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS profiles_protect_columns ON public.profiles;
CREATE TRIGGER profiles_protect_columns BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();

-- 2. Pacotes de exemplo -------------------------------------------------------
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.trips.is_sample IS 'R6d: pacote publicado como exemplo (leitura pública)';
CREATE INDEX IF NOT EXISTS idx_trips_sample ON public.trips (is_sample) WHERE is_sample;

CREATE OR REPLACE FUNCTION public.protect_trip_sample()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF NEW.is_sample AND (TG_OP = 'INSERT' OR NOT OLD.is_sample) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Só a administradora publica pacotes de exemplo.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trips_protect_sample ON public.trips;
CREATE TRIGGER trips_protect_sample BEFORE INSERT OR UPDATE OF is_sample ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.protect_trip_sample();

CREATE OR REPLACE FUNCTION public.is_sample_trip(p_trip_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.trips WHERE id = p_trip_id AND is_sample);
$function$;

-- Só leitura: a política antiga (dona da viagem faz tudo) continua valendo
DROP POLICY IF EXISTS "Leitura pública de pacotes de exemplo" ON public.trips;
CREATE POLICY "Leitura pública de pacotes de exemplo" ON public.trips
  FOR SELECT TO anon, authenticated USING (is_sample);

DROP POLICY IF EXISTS "Leitura pública dos itens de exemplo" ON public.package_items;
CREATE POLICY "Leitura pública dos itens de exemplo" ON public.package_items
  FOR SELECT TO anon, authenticated USING (public.is_sample_trip(trip_id));

-- 3. Limite de pacotes: administradora não tem limite -------------------------
CREATE OR REPLACE FUNCTION public.enforce_trip_limit()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_limit INT; v_count INT; v_admin BOOLEAN;
BEGIN
  IF NEW.status = 'arquivado' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'arquivado' THEN RETURN NEW; END IF;
  SELECT COALESCE(max_trips, 5), COALESCE(is_admin, false) INTO v_limit, v_admin
    FROM public.profiles WHERE id = NEW.user_id;
  IF v_admin THEN RETURN NEW; END IF;
  SELECT COUNT(*) INTO v_count FROM public.trips
   WHERE user_id = NEW.user_id AND status <> 'arquivado' AND id <> NEW.id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Limite de % viagens ativas atingido. Arquive uma viagem para criar outra.', v_limit
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

-- 4. Atividade: quem usa o site, mesmo sem novo login, não é conta parada -----
CREATE OR REPLACE FUNCTION public.touch_my_activity()
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  UPDATE public.profiles SET last_sign_in_at = now() WHERE id = auth.uid();
$function$;
REVOKE EXECUTE ON FUNCTION public.touch_my_activity() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.touch_my_activity() TO authenticated;

-- 5. Contas sem acesso há mais de p_days dias (o robô chama com 60) -----------
CREATE OR REPLACE FUNCTION public.purge_inactive_accounts(p_days integer DEFAULT 60)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_count INT; v_days INT := GREATEST(COALESCE(p_days, 60), 30);
BEGIN
  WITH deleted AS (
    DELETE FROM auth.users
     WHERE id IN (
       SELECT id FROM public.profiles
        WHERE COALESCE(last_sign_in_at, created_at) < NOW() - make_interval(days => v_days)
          AND NOT COALESCE(is_admin, false)
          AND email NOT ILIKE '%@garimpatrip.com.br'
          AND email NOT ILIKE '%carolaraujo%'
     )
    RETURNING id
  )
  SELECT COUNT(*) INTO v_count FROM deleted;
  RETURN v_count;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.purge_inactive_accounts(integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.purge_inactive_accounts(integer) TO service_role;

REVOKE EXECUTE ON FUNCTION public.is_sample_trip(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.is_sample_trip(uuid) TO anon, authenticated, service_role;
GRANT  EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

INSERT INTO public.schema_migrations (version, description)
VALUES ('010', 'Pacotes de exemplo, administradora, atividade e contas inativas (R6d)')
ON CONFLICT (version) DO NOTHING;

COMMIT;
