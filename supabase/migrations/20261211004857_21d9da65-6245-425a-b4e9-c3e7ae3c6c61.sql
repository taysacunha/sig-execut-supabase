-- 1) Consultas de permissão por aba: só respondem sobre o próprio chamador, admins ou rotinas internas
CREATE OR REPLACE FUNCTION public.despesas_nivel_aba(_user_id uuid, _aba text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN NOT coalesce(
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE) THEN 'sem_acesso'
    WHEN public.has_role(_user_id, 'super_admin'::app_role) THEN 'delete'
    ELSE COALESCE(
      (SELECT nivel FROM public.despesas_aba_permissoes
        WHERE user_id = _user_id AND aba = _aba),
      CASE WHEN public.has_role(_user_id, 'admin'::app_role)
           THEN 'delete' ELSE 'sem_acesso' END
    )
  END
$function$;

REVOKE EXECUTE ON FUNCTION public.despesas_nivel_aba(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.despesas_pode_ver_aba(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.despesas_pode_editar_aba(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.despesas_pode_excluir_aba(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.despesas_nivel_aba(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.despesas_pode_ver_aba(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.despesas_pode_editar_aba(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.despesas_pode_excluir_aba(uuid, text) TO authenticated, service_role;

-- 2) Totais do painel: apenas usuários conectados
CREATE OR REPLACE FUNCTION public.get_dashboard_counts()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado.' USING ERRCODE = '42501';
  END IF;
  RETURN json_build_object(
    'brokers', (SELECT COUNT(*) FROM brokers WHERE is_active = true),
    'locations', (SELECT COUNT(*) FROM locations WHERE is_active = true),
    'schedules', (SELECT COUNT(*) FROM generated_schedules WHERE is_active = true)
  );
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.get_dashboard_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_counts() TO authenticated, service_role;

-- 3) Repasses: respeitar os centros de custo permitidos do chamador
CREATE OR REPLACE FUNCTION public.despesas_repasse_criar_conta(_proprietario_id uuid, _centro_custo_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.despesas_pode_editar_aba(auth.uid(), 'repasses') THEN
    RAISE EXCEPTION 'Sem permissão para criar repasses.';
  END IF;
  IF _centro_custo_id IS NULL OR NOT (
       public.is_admin_or_super(auth.uid())
       OR _centro_custo_id IN (SELECT public.despesas_centros_permitidos(auth.uid()))) THEN
    RAISE EXCEPTION 'Você não tem acesso a este centro de custo.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.despesas_repasse_contas(proprietario_id, centro_custo_id, created_by)
  VALUES (_proprietario_id, _centro_custo_id, auth.uid())
  ON CONFLICT (proprietario_id, centro_custo_id) DO UPDATE SET updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.despesas_repasse_add_competencia(_conta_id uuid, _competencia date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_conta record;
  v_ini date;
  v_repasse_id uuid;
  v_prev_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.despesas_pode_editar_aba(auth.uid(), 'repasses') THEN
    RAISE EXCEPTION 'Sem permissão para editar repasses.';
  END IF;

  SELECT * INTO v_conta FROM public.despesas_repasse_contas WHERE id = _conta_id;
  IF v_conta IS NULL
     OR NOT (public.is_admin_or_super(auth.uid())
             OR v_conta.centro_custo_id IN (SELECT public.despesas_centros_permitidos(auth.uid()))) THEN
    -- mesma mensagem para conta inexistente ou fora do escopo, sem revelar a existência
    RAISE EXCEPTION 'Conta de repasse não encontrada.';
  END IF;

  v_ini := date_trunc('month', _competencia)::date;

  SELECT id INTO v_repasse_id
    FROM public.despesas_repasses
   WHERE conta_id = _conta_id AND competencia = v_ini;

  IF v_repasse_id IS NOT NULL THEN
    RETURN v_repasse_id;
  END IF;

  -- competência anterior (para copiar os beneficiários)
  SELECT id INTO v_prev_id
    FROM public.despesas_repasses
   WHERE conta_id = _conta_id AND competencia < v_ini
   ORDER BY competencia DESC
   LIMIT 1;

  v_repasse_id := public.despesas_montar_repasse(
    v_conta.proprietario_id, v_ini, v_conta.centro_custo_id
  );

  UPDATE public.despesas_repasses SET conta_id = _conta_id WHERE id = v_repasse_id;

  IF v_prev_id IS NOT NULL THEN
    INSERT INTO public.despesas_repasse_beneficiarios(
      repasse_id, pessoa_id, valor, valor_limite, is_residual, ordem, observacao
    )
    SELECT v_repasse_id, b.pessoa_id, 0, b.valor_limite, b.is_residual, b.ordem, b.observacao
      FROM public.despesas_repasse_beneficiarios b
     WHERE b.repasse_id = v_prev_id
    ON CONFLICT (repasse_id, pessoa_id) DO NOTHING;
  END IF;

  RETURN v_repasse_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.despesas_repasse_criar_conta(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.despesas_repasse_add_competencia(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.despesas_repasse_criar_conta(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.despesas_repasse_add_competencia(uuid, date) TO authenticated, service_role;

-- 4) Administrador não concede permissão a si mesmo (apenas Super Administrador pode)
CREATE POLICY despesas_cc_perm_sem_autoconcessao_ins ON public.despesas_centros_custo_permissoes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY despesas_cc_perm_sem_autoconcessao_upd ON public.despesas_centros_custo_permissoes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY contas_perm_sem_autoconcessao_ins ON public.despesas_contas_bancarias_permissoes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY contas_perm_sem_autoconcessao_upd ON public.despesas_contas_bancarias_permissoes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (user_id <> auth.uid() OR public.has_role(auth.uid(), 'super_admin'::app_role));

-- 5) Créditos de folga/férias: validar gravações feitas diretamente pelo usuário
CREATE OR REPLACE FUNCTION public.ferias_folgas_creditos_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Rotinas internas (funções privilegiadas e serviço) já validam as próprias regras.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.tipo <> 'folga' THEN
      RAISE EXCEPTION 'Créditos de férias são gerados apenas pela ação "Antecipar Retorno das Férias".' USING ERRCODE = '42501';
    END IF;
    IF NEW.dias <> 1 OR NEW.status <> 'disponivel'
       OR NEW.utilizado_em IS NOT NULL OR NEW.utilizado_referencia IS NOT NULL THEN
      RAISE EXCEPTION 'O crédito de folga deve ser de 1 dia e nascer como disponível.';
    END IF;
    IF coalesce(btrim(NEW.justificativa), '') = '' THEN
      RAISE EXCEPTION 'Informe a justificativa do crédito.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ferias_folgas f
                    WHERE f.colaborador_id = NEW.colaborador_id AND f.data_sabado = NEW.origem_data) THEN
      RAISE EXCEPTION 'O crédito de folga só pode ser gerado a partir de uma folga programada para o colaborador nessa data.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ferias_folgas_creditos c
                WHERE c.colaborador_id = NEW.colaborador_id AND c.tipo = 'folga'
                  AND c.origem_data = NEW.origem_data AND c.status <> 'estornado') THEN
      RAISE EXCEPTION 'Já existe um crédito gerado para a folga deste colaborador nessa data.';
    END IF;
    NEW.created_by := auth.uid();
    RETURN NEW;
  END IF;

  IF NEW.colaborador_id IS DISTINCT FROM OLD.colaborador_id
     OR NEW.tipo IS DISTINCT FROM OLD.tipo
     OR NEW.dias IS DISTINCT FROM OLD.dias
     OR NEW.origem_data IS DISTINCT FROM OLD.origem_data
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Colaborador, tipo, dias e data de origem de um crédito não podem ser alterados.';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ferias_folgas_creditos_validar() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ferias_folgas_creditos_validar_trg ON public.ferias_folgas_creditos;
CREATE TRIGGER ferias_folgas_creditos_validar_trg
  BEFORE INSERT OR UPDATE ON public.ferias_folgas_creditos
  FOR EACH ROW EXECUTE FUNCTION public.ferias_folgas_creditos_validar();