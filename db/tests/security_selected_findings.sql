-- Selected security fixes: rollback-only tests, never alter auth.users.
BEGIN;
DO $checks$
DECLARE u uuid; allowed boolean; definition text;
BEGIN
  IF has_function_privilege('authenticated','public.make_first_admin(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.make_first_admin(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Client can bootstrap administrator';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename='estoque_usuarios_unidades'
    AND policyname='Editors can manage estoque_usuarios_unidades') THEN
    RAISE EXCEPTION 'Inventory editors still manage unit access';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='estoque_usuarios_unidades'
    AND cmd='ALL' AND qual LIKE '%is_admin_or_super%') THEN
    RAISE EXCEPTION 'Administrator management was lost';
  END IF;
  SELECT pg_get_functiondef('public.despesas_montar_repasse_interno(uuid,date,uuid)'::regprocedure) INTO definition;
  IF position('WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_receber''' IN definition)=0
    OR position('WHERE l.centro_custo_id = _centro_custo_id AND l.tipo = ''a_pagar''' IN definition)=0 THEN
    RAISE EXCEPTION 'Repasse sources are not cost-center scoped';
  END IF;
  SELECT id INTO STRICT u FROM auth.users WHERE lower(email)='brunumorais@gmail.com' AND email_confirmed_at IS NOT NULL;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
  IF NOT dev_tracker_privado.dev_owner_verificado() THEN RAISE EXCEPTION 'Verified owner lost access'; END IF;
  -- A forged email claim for an unverified or different account must not authorize.
  SELECT id INTO u FROM auth.users WHERE email_confirmed_at IS NULL LIMIT 1;
  u := coalesce(u,'00000000-0000-0000-0000-000000000099'::uuid);
  PERFORM set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated','email','brunumorais@gmail.com')::text,true);
  IF dev_tracker_privado.dev_owner_verificado() THEN RAISE EXCEPTION 'Unverified identity accepted'; END IF;
  IF EXISTS(SELECT 1 FROM pg_policies WHERE tablename IN ('dev_tracker_log','dev_tracker')
    AND (qual NOT LIKE '%dev_owner_verificado%' OR with_check NOT LIKE '%dev_owner_verificado%')) THEN
    RAISE EXCEPTION 'History policy still trusts email claims';
  END IF;
END $checks$;

-- Execute production repasse logic against isolated temporary fixtures.
CREATE TEMP TABLE despesas_lancamentos(id uuid, descricao text, valor_pago numeric, tipo text, data_vencimento date, pessoa_id uuid, centro_custo_id uuid);
CREATE TEMP TABLE despesas_imoveis(id uuid, proprietario_id uuid, centro_custo_id uuid, taxa_administracao_pct numeric);
CREATE TEMP TABLE despesas_repasses(id uuid DEFAULT gen_random_uuid(), proprietario_id uuid, centro_custo_id uuid, competencia date, created_by uuid, updated_at timestamptz DEFAULT now(), UNIQUE(proprietario_id,competencia,centro_custo_id));
CREATE TEMP TABLE despesas_repasse_itens(id uuid DEFAULT gen_random_uuid(), repasse_id uuid, tipo text, origem text, imovel_id uuid, lancamento_id uuid, descricao text, valor numeric);
CREATE FUNCTION pg_temp.despesas_repasse_recalcular(uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;
DO $repasse$
DECLARE owner_id uuid := gen_random_uuid(); center_a uuid := gen_random_uuid(); center_b uuid := gen_random_uuid(); repasse_id uuid; definition text;
BEGIN
  SELECT pg_get_functiondef('public.despesas_montar_repasse_interno(uuid,date,uuid)'::regprocedure) INTO definition;
  EXECUTE replace(definition,'public.despesas_','pg_temp.despesas_');
  INSERT INTO pg_temp.despesas_imoveis VALUES (gen_random_uuid(),owner_id,center_a,10),(gen_random_uuid(),owner_id,center_b,10);
  INSERT INTO pg_temp.despesas_lancamentos VALUES
    (gen_random_uuid(),'Aluguel permitido',100,'a_receber','2026-12-10',owner_id,center_a),
    (gen_random_uuid(),'Aluguel restrito',900,'a_receber','2026-12-10',owner_id,center_b),
    (gen_random_uuid(),'IPTU permitido',20,'a_pagar','2026-12-10',owner_id,center_a),
    (gen_random_uuid(),'IPTU restrito',800,'a_pagar','2026-12-10',owner_id,center_b);
  repasse_id := pg_temp.despesas_montar_repasse_interno(owner_id,'2026-12-01',center_a);
  IF (SELECT count(*) FROM pg_temp.despesas_repasse_itens WHERE tipo='credito')<>1
    OR (SELECT sum(valor) FROM pg_temp.despesas_repasse_itens WHERE tipo='credito')<>100
    OR (SELECT sum(valor) FROM pg_temp.despesas_repasse_itens WHERE origem='encargo')<>20
    OR (SELECT sum(valor) FROM pg_temp.despesas_repasse_itens WHERE origem='taxa_admin')<>10 THEN
    RAISE EXCEPTION 'Repasse included restricted entries or wrong administration fee';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_temp.despesas_repasse_itens x JOIN pg_temp.despesas_imoveis i ON i.id=x.imovel_id WHERE i.centro_custo_id<>center_a) THEN
    RAISE EXCEPTION 'Repasse disclosed restricted properties';
  END IF;
  PERFORM pg_temp.despesas_montar_repasse_interno(owner_id,'2026-12-01',center_a);
  IF (SELECT count(*) FROM pg_temp.despesas_repasse_itens)<>3 THEN RAISE EXCEPTION 'Repeated repasse duplicated entries'; END IF;
END $repasse$;

-- Simulate disabled account with a stored high privilege; never change Auth data.
CREATE OR REPLACE FUNCTION public.conta_ativa(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
DO $$ BEGIN
  IF public.despesas_nivel_aba(auth.uid(),'linhas')<>'sem_acesso' THEN RAISE EXCEPTION 'Disabled user retains phone-line access'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.is_admin_or_super(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.can_edit_system(_user_id uuid, _system text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.make_first_admin(auth.uid());
    RAISE EXCEPTION 'Bootstrap should have been denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.estoque_usuarios_unidades(user_id,unidade_id) VALUES(auth.uid(),gen_random_uuid());
    RAISE EXCEPTION 'Inventory editor should not grant unit access';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
