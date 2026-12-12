-- 1) Conta ativa (não banida)
CREATE OR REPLACE FUNCTION public.conta_ativa(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = _user_id
      AND u.banned_until IS NOT NULL
      AND u.banned_until > now()
  );
$$;
REVOKE ALL ON FUNCTION public.conta_ativa(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conta_ativa(uuid) TO service_role;

-- 2) Helpers de permissão: respondem só para o próprio chamador, admins ou rotinas internas
CREATE OR REPLACE FUNCTION public.is_admin_or_super(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id
        AND role IN ('super_admin', 'admin')
    ) AND public.conta_ativa(_user_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN FALSE
    WHEN NOT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE) THEN FALSE
    ELSE EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id AND role = _role
    ) AND public.conta_ativa(_user_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
RETURNS app_role
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT role
  FROM public.user_roles
  WHERE user_id = _user_id
    AND coalesce(
      (_user_id = auth.uid() AND public.conta_ativa(_user_id))
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.get_user_systems(_user_id uuid)
RETURNS TABLE(system_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT sa.system_name
  FROM public.system_access sa
  WHERE sa.user_id = _user_id
    AND coalesce(
      (_user_id = auth.uid() AND public.conta_ativa(_user_id))
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
  ORDER BY sa.system_name
$$;

CREATE OR REPLACE FUNCTION public.get_user_name(_user_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT name FROM public.user_profiles
  WHERE user_id = _user_id
    AND coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_system_access(_user_id uuid, _system text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
    AND EXISTS (
      SELECT 1 FROM public.system_access
      WHERE user_id = _user_id AND system_name = _system
    )
    AND public.conta_ativa(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.can_view_system(_user_id uuid, _system text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
    AND EXISTS (
      SELECT 1 FROM public.system_access
      WHERE user_id = _user_id AND system_name = _system
    )
    AND public.conta_ativa(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.can_edit_system(_user_id uuid, _system text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE)
    AND EXISTS (
      SELECT 1 FROM public.system_access
      WHERE user_id = _user_id
        AND system_name = _system
        AND permission_type = 'view_edit'
    )
    AND public.conta_ativa(_user_id)
$$;

REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_systems(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_name(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_systems(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_name(uuid) TO authenticated, service_role;

-- 3) Relatórios: respeitam o RLS do chamador e não respondem a anônimos
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.get_top_brokers_hybrid(text, integer)',
    'public.get_broker_performance_hybrid(date, date)',
    'public.get_location_performance_hybrid(date, date)',
    'public.get_dashboard_stats_hybrid(text)',
    'public.get_top_brokers(integer, integer)',
    'public.get_shift_stats(integer)',
    'public.get_sales_dashboard_summary(text)',
    'public.get_sales_team_vgv_ranking(text)',
    'public.get_sales_broker_vgv_ranking(text)',
    'public.get_dashboard_summary()',
    'public.get_location_performance(date, date)',
    'public.get_broker_performance(date, date)'
  ] LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY INVOKER', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;

-- 4) Recalcular saldo de placas: apenas interno (gatilho)
REVOKE ALL ON FUNCTION public.recalcular_saldo_placas(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalcular_saldo_placas(uuid, uuid) TO service_role;

-- 5) Status de férias: só editores disparam; visualizadores não alteram nada
CREATE OR REPLACE FUNCTION public.atualizar_status_ferias()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') = 'service_role' THEN
    PERFORM public.atualizar_status_ferias_interno();
    RETURN;
  END IF;
  IF auth.uid() IS NULL OR NOT public.can_view_system(auth.uid(), 'ferias') THEN
    RAISE EXCEPTION 'Sem permissão para atualizar o status das férias.' USING ERRCODE = '42501';
  END IF;
  IF public.can_edit_system(auth.uid(), 'ferias') THEN
    PERFORM public.atualizar_status_ferias_interno();
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.atualizar_status_ferias() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_status_ferias() TO authenticated, service_role;

-- Rotina diária (1x por dia) para manter o status em dia também para quem só visualiza
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('ferias-atualizar-status-diario', '10 3 * * *',
      'SELECT public.atualizar_status_ferias_interno()');
  END IF;
END $$;