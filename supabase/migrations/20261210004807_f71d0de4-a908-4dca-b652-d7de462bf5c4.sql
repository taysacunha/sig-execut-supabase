-- =====================================================================
-- Correções de segurança: rotinas privilegiadas, consultas de permissão,
-- aprovações restritas e autenticação do agendador de despesas.
-- =====================================================================

-- 1) Recalculadores internos: só são usados por gatilhos e rotinas do banco.
REVOKE ALL ON FUNCTION public.despesas_recalcular_lancamento(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.despesas_repasse_recalcular(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.despesas_recalcular_lancamento(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.despesas_repasse_recalcular(uuid) TO service_role;

-- 2) Gerador legado de encargos de veículo (substituído pelas rotinas de ciclo).
REVOKE ALL ON FUNCTION public.despesas_gerar_encargos_veiculo(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.despesas_gerar_encargos_veiculo(uuid, integer) TO service_role;

-- 3) Encargos de imóvel: implementação interna + invólucro com permissão.
ALTER FUNCTION public.despesas_gerar_encargos_imovel(uuid, integer) RENAME TO despesas_gerar_encargos_imovel_interno;
REVOKE ALL ON FUNCTION public.despesas_gerar_encargos_imovel_interno(uuid, integer) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.despesas_gerar_encargos_imovel(_imovel_id uuid, _ano integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_centro uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.despesas_pode_editar_aba(auth.uid(), 'imoveis') THEN
    RAISE EXCEPTION 'Sem permissão para gerar encargos de imóveis.' USING ERRCODE = '42501';
  END IF;
  SELECT centro_custo_id INTO v_centro FROM public.despesas_imoveis WHERE id = _imovel_id;
  IF v_centro IS NULL OR v_centro NOT IN (SELECT public.despesas_centros_permitidos(auth.uid())) THEN
    RAISE EXCEPTION 'Sem permissão para este imóvel.' USING ERRCODE = '42501';
  END IF;
  RETURN public.despesas_gerar_encargos_imovel_interno(_imovel_id, _ano);
END;
$$;
REVOKE ALL ON FUNCTION public.despesas_gerar_encargos_imovel(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.despesas_gerar_encargos_imovel(uuid, integer) TO authenticated, service_role;

-- 4) Lançamento de aquisição de bem.
ALTER FUNCTION public.despesas_gerar_lancamento_bem(uuid) RENAME TO despesas_gerar_lancamento_bem_interno;
REVOKE ALL ON FUNCTION public.despesas_gerar_lancamento_bem_interno(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.despesas_gerar_lancamento_bem(_pagamento_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_centro uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.despesas_pode_editar_aba(auth.uid(), 'bens') THEN
    RAISE EXCEPTION 'Sem permissão para gerar lançamentos de bens.' USING ERRCODE = '42501';
  END IF;
  SELECT b.centro_custo_id INTO v_centro
    FROM public.despesas_bem_pagamentos p
    JOIN public.despesas_bens b ON b.id = p.bem_id
   WHERE p.id = _pagamento_id;
  IF v_centro IS NULL OR v_centro NOT IN (SELECT public.despesas_centros_permitidos(auth.uid())) THEN
    RAISE EXCEPTION 'Sem permissão para este bem.' USING ERRCODE = '42501';
  END IF;
  RETURN public.despesas_gerar_lancamento_bem_interno(_pagamento_id);
END;
$$;
REVOKE ALL ON FUNCTION public.despesas_gerar_lancamento_bem(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.despesas_gerar_lancamento_bem(uuid) TO authenticated, service_role;

-- 5) Montagem de repasse.
ALTER FUNCTION public.despesas_montar_repasse(uuid, date, uuid) RENAME TO despesas_montar_repasse_interno;
REVOKE ALL ON FUNCTION public.despesas_montar_repasse_interno(uuid, date, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.despesas_montar_repasse(_proprietario_id uuid, _competencia date, _centro_custo_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.despesas_pode_editar_aba(auth.uid(), 'repasses') THEN
    RAISE EXCEPTION 'Sem permissão para editar repasses.' USING ERRCODE = '42501';
  END IF;
  IF _centro_custo_id IS NULL OR _centro_custo_id NOT IN (SELECT public.despesas_centros_permitidos(auth.uid())) THEN
    RAISE EXCEPTION 'Sem permissão para este centro de custo.' USING ERRCODE = '42501';
  END IF;
  RETURN public.despesas_montar_repasse_interno(_proprietario_id, _competencia, _centro_custo_id);
END;
$$;
REVOKE ALL ON FUNCTION public.despesas_montar_repasse(uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.despesas_montar_repasse(uuid, date, uuid) TO authenticated, service_role;

-- 6) Atualização de status de férias: exige acesso ao sistema de Férias.
ALTER FUNCTION public.atualizar_status_ferias() RENAME TO atualizar_status_ferias_interno;
REVOKE ALL ON FUNCTION public.atualizar_status_ferias_interno() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.atualizar_status_ferias()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') <> 'service_role'
     AND (auth.uid() IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.system_access WHERE user_id = auth.uid() AND system_name = 'ferias'
     )) THEN
    RAISE EXCEPTION 'Sem permissão para atualizar o status das férias.' USING ERRCODE = '42501';
  END IF;
  PERFORM public.atualizar_status_ferias_interno();
END;
$$;
REVOKE ALL ON FUNCTION public.atualizar_status_ferias() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_status_ferias() TO authenticated, service_role;

-- 7) Primeiro administrador: somente a própria conta e só se não houver admin algum.
CREATE OR REPLACE FUNCTION public.make_first_admin(_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Não autorizado' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role IN ('admin', 'super_admin')) THEN
    RAISE EXCEPTION 'Já existe um admin no sistema';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (_user_id, 'admin');

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.make_first_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.make_first_admin(uuid) TO authenticated, service_role;

-- 8) Consultas de permissão: só respondem sobre o próprio usuário
--    (ou para administradores e rotinas internas).
CREATE OR REPLACE FUNCTION public.can_view_system(_user_id uuid, _system text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT (
      _user_id = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.system_access
      WHERE user_id = _user_id
        AND system_name = _system
    )
$$;

CREATE OR REPLACE FUNCTION public.admin_edits_system(_admin uuid, _system text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN _admin IS NULL OR _system IS NULL THEN FALSE
    WHEN NOT coalesce(
      _admin = auth.uid()
      OR coalesce(auth.role(), 'service_role') = 'service_role'
      OR public.is_admin_or_super(auth.uid()), FALSE) THEN FALSE
    ELSE EXISTS (
      SELECT 1 FROM public.system_access
      WHERE user_id = _admin
        AND system_name = _system
        AND permission_type = 'view_edit'
    )
  END;
$$;
REVOKE ALL ON FUNCTION public.admin_edits_system(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_edits_system(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.despesas_centros_permitidos(_user_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT x.id FROM (
    SELECT c.id FROM public.despesas_centros_custo c
    WHERE c.is_active = true
      AND (public.has_role(_user_id, 'super_admin'::app_role) OR public.has_role(_user_id, 'admin'::app_role))
    UNION
    SELECT p.centro_custo_id FROM public.despesas_centros_custo_permissoes p
    JOIN public.despesas_centros_custo c ON c.id = p.centro_custo_id
    WHERE p.user_id = _user_id AND c.is_active = true
  ) x
  WHERE coalesce(
    _user_id = auth.uid()
    OR coalesce(auth.role(), 'service_role') = 'service_role'
    OR public.is_admin_or_super(auth.uid()), FALSE);
$$;

-- 9) Avaliações de corretores: exclusão apenas por administradores.
DROP POLICY IF EXISTS "Vendas editors can delete broker_evaluations" ON public.broker_evaluations;
CREATE POLICY "Admins can delete broker_evaluations"
ON public.broker_evaluations
FOR DELETE
TO authenticated
USING (
  public.can_edit_system(auth.uid(), 'vendas')
  AND public.is_admin_or_super(auth.uid())
);

-- 10) Formulário anual: aprovar/rejeitar apenas admin, superadmin ou gerente.
CREATE OR REPLACE FUNCTION public.ferias_formulario_anual_proteger_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF (TG_OP = 'INSERT' AND coalesce(NEW.status, 'pendente') <> 'pendente')
     OR (TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status
         AND coalesce(NEW.status, 'pendente') <> 'pendente') THEN
    IF NOT coalesce(
         public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'manager'::app_role), FALSE) THEN
      RAISE EXCEPTION 'Apenas administradores ou gerentes podem aprovar ou rejeitar formulários anuais.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_ferias_formulario_anual_proteger_status ON public.ferias_formulario_anual;
CREATE TRIGGER trg_ferias_formulario_anual_proteger_status
BEFORE INSERT OR UPDATE ON public.ferias_formulario_anual
FOR EACH ROW EXECUTE FUNCTION public.ferias_formulario_anual_proteger_status();

-- 11) Centros de custo: reativação apenas por administradores.
CREATE OR REPLACE FUNCTION public.despesas_centro_custo_proteger_reativacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.is_active = true AND OLD.is_active IS DISTINCT FROM true
     AND NOT coalesce(public.is_admin_or_super(auth.uid()), FALSE) THEN
    RAISE EXCEPTION 'Apenas administradores podem reativar um centro de custo.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_despesas_centro_custo_proteger_reativacao ON public.despesas_centros_custo;
CREATE TRIGGER trg_despesas_centro_custo_proteger_reativacao
BEFORE UPDATE OF is_active ON public.despesas_centros_custo
FOR EACH ROW EXECUTE FUNCTION public.despesas_centro_custo_proteger_reativacao();

-- 12) Estoque: criar (ou converter em) material do tipo placa apenas por administradores.
CREATE OR REPLACE FUNCTION public.estoque_materiais_proteger_placa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), 'service_role') = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.is_placa = true
     AND (TG_OP = 'INSERT' OR OLD.is_placa IS DISTINCT FROM true)
     AND NOT coalesce(public.is_admin_or_super(auth.uid()), FALSE) THEN
    RAISE EXCEPTION 'Apenas administradores podem cadastrar materiais do tipo placa.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_estoque_materiais_proteger_placa ON public.estoque_materiais;
CREATE TRIGGER trg_estoque_materiais_proteger_placa
BEFORE INSERT OR UPDATE ON public.estoque_materiais
FOR EACH ROW EXECUTE FUNCTION public.estoque_materiais_proteger_placa();

-- 13) Agendador de despesas: senha de uso único gerada pelo próprio agendamento.
CREATE TABLE public.despesas_scheduler_tokens (
  token uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.despesas_scheduler_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.despesas_scheduler_tokens TO service_role;
ALTER TABLE public.despesas_scheduler_tokens ENABLE ROW LEVEL SECURITY;
-- Sem políticas: nenhum usuário do aplicativo lê ou grava nesta tabela.

SELECT cron.alter_job(
  (SELECT jobid FROM cron.job WHERE jobname = 'despesas-scheduler-diario'),
  command := $cmd$
  delete from public.despesas_scheduler_tokens where created_at < now() - interval '1 day';
  with t as (
    insert into public.despesas_scheduler_tokens default values returning token
  )
  select net.http_post(
    url := 'https://msbhhsrtfqfqcsofnsuy.supabase.co/functions/v1/despesas-scheduler',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1zYmhoc3J0ZnFmcWNzb2Zuc3V5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE1NDgxMTcsImV4cCI6MjA4NzEyNDExN30.ZWYn_dqPRD4GXL-I8qCdStZ2VawmeUN_uG10qwLT_Ic',
      'Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1zYmhoc3J0ZnFmcWNzb2Zuc3V5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE1NDgxMTcsImV4cCI6MjA4NzEyNDExN30.ZWYn_dqPRD4GXL-I8qCdStZ2VawmeUN_uG10qwLT_Ic',
      'x-scheduler-token', t.token::text
    ),
    body := jsonb_build_object('trigger','cron','time', now()::text)
  ) from t;
  $cmd$
);