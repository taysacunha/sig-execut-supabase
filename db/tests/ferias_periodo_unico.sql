-- 30 dias direto em Padrão e em Exceção, com permissões reais; todos os dados são revertidos.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid; c uuid := gen_random_uuid(); fid uuid; f public.ferias_ferias; falhou boolean;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' AND public.conta_ativa(user_id) LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  IF editor IS NULL OR setor IS NULL THEN RAISE EXCEPTION 'Editor ativo e setor são necessários.'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c,'Teste período único','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';
  -- Exceção sem venda, como já existia
  INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_unico,is_excecao,excecao_justificativa,status)
  VALUES(c,'2096-10-01','2096-10-30',true,true,'A interesse da Diretoria','aprovada') RETURNING id INTO fid;
  -- Passa para Padrão vendendo 10 dias
  UPDATE public.ferias_ferias SET is_excecao=false,vender_dias=true,dias_vendidos=10,quinzena1_fim='2096-10-20' WHERE id=fid;
  SELECT * INTO f FROM public.ferias_ferias WHERE id=fid;
  IF f.is_excecao OR f.excecao_motivo IS NOT NULL OR f.excecao_justificativa IS NOT NULL OR f.dias_vendidos<>10 OR f.quinzena_venda<>1 OR f.dias_vendidos_q1<>10 THEN RAISE EXCEPTION 'Padrão com venda não foi gravado.'; END IF;
  -- Exceção guarda o gozo interno
  UPDATE public.ferias_ferias SET is_excecao=true,excecao_justificativa='A interesse da Diretoria',gozo_flexivel=true,gozo_diferente=true,gozo_quinzena1_inicio='2096-11-01',gozo_quinzena1_fim='2096-11-20' WHERE id=fid;
  INSERT INTO public.ferias_gozo_periodos(ferias_id,tipo,referencia_periodo,numero,dias,data_inicio,data_fim) VALUES(fid,'gozo_diferente',1,1,20,'2096-11-01','2096-11-20');
  SELECT * INTO f FROM public.ferias_ferias WHERE id=fid;
  IF NOT f.gozo_flexivel OR f.gozo_quinzena1_inicio<>'2096-11-01' OR f.excecao_motivo<>'periodo_unico_30' OR f.dias_vendidos<>10 OR f.quinzena1_fim<>'2096-10-20' THEN RAISE EXCEPTION 'Gozo interno descartado.'; END IF;
  -- Continuam recusados
  falhou:=false; BEGIN UPDATE public.ferias_ferias SET excecao_justificativa='' WHERE id=fid; EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Exceção sem justificativa aceita.'; END IF;
  falhou:=false; BEGIN UPDATE public.ferias_ferias SET dias_vendidos=11,quinzena1_fim='2096-10-19' WHERE id=fid; EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Venda acima de 10 aceita.'; END IF;
  falhou:=false; BEGIN UPDATE public.ferias_ferias SET quinzena2_inicio='2096-12-01',quinzena2_fim='2096-12-15' WHERE id=fid; EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION '2º período aceito.'; END IF;
  SET CONSTRAINTS ALL IMMEDIATE;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PERIODO_UNICO_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Período único aprovado; dados revertidos.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) THEN RAISE EXCEPTION 'Dados de teste persistiram.'; END IF;
END $tests$;
