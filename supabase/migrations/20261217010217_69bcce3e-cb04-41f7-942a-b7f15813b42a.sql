-- Restrict repasse sources to the already-authorized cost center.
DO $fix$
DECLARE old_definition text; new_definition text;
BEGIN
  SELECT pg_get_functiondef('public.despesas_montar_repasse_interno(uuid,date,uuid)'::regprocedure) INTO old_definition;
  new_definition := replace(old_definition, 'WHERE l.tipo = ''a_receber''', 'WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_receber''');
  new_definition := replace(new_definition, 'WHERE l.tipo = ''a_pagar''', 'WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_pagar''');
  new_definition := replace(new_definition, 'LEFT JOIN public.despesas_imoveis i ON i.proprietario_id = _proprietario_id', 'LEFT JOIN public.despesas_imoveis i ON i.proprietario_id = _proprietario_id AND i.centro_custo_id = _centro_custo_id');
  IF new_definition = old_definition OR position('WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_receber''' IN new_definition)=0 OR position('WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_pagar''' IN new_definition)=0 THEN
    RAISE EXCEPTION 'Definição do repasse mudou; revisão necessária.';
  END IF;
  EXECUTE new_definition;
END $fix$;

-- Keep the administrative policy and own-link reads, remove editor grants.
DROP POLICY "Editors can manage estoque_usuarios_unidades" ON public.estoque_usuarios_unidades;

CREATE OR REPLACE FUNCTION public.despesas_nivel_aba(_user_id uuid, _aba text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN _user_id IS NULL OR NOT public.conta_ativa(_user_id) THEN 'sem_acesso'
    WHEN NOT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE) THEN 'sem_acesso'
    WHEN public.has_role(_user_id, 'super_admin'::app_role) THEN 'delete'
    ELSE COALESCE(
      (SELECT nivel FROM public.despesas_aba_permissoes WHERE user_id = _user_id AND aba = _aba),
      CASE WHEN public.has_role(_user_id, 'admin'::app_role) THEN 'delete' ELSE 'sem_acesso' END
    )
  END
$function$;

-- Validate the mailbox against the authoritative account, not a client claim.
CREATE OR REPLACE FUNCTION public.dev_owner_verificado()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(u.email) = 'brunumorais@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
  )
$function$;
REVOKE ALL ON FUNCTION public.dev_owner_verificado() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dev_owner_verificado() TO authenticated, service_role;
ALTER POLICY "Dev owner manages dev_tracker_log" ON public.dev_tracker_log
  USING (public.dev_owner_verificado()) WITH CHECK (public.dev_owner_verificado());
ALTER POLICY "Dev owner manages dev_tracker" ON public.dev_tracker
  USING (public.dev_owner_verificado()) WITH CHECK (public.dev_owner_verificado());

-- Initial administration is never claimable through the client API.
REVOKE EXECUTE ON FUNCTION public.make_first_admin(uuid) FROM PUBLIC, anon, authenticated;
