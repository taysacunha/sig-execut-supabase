-- Valida regra com editor real; todas as linhas de teste são revertidas.
DO $tests$
DECLARE editor uuid; setor uuid; unidade uuid; c uuid := gen_random_uuid(); fid uuid; falhou boolean;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' AND public.conta_ativa(user_id) LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  IF editor IS NULL OR setor IS NULL THEN RAISE EXCEPTION 'Editor ativo e setor são necessários.'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c,'Teste concessivo','1990-01-01','2025-02-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';
  falhou:=false;
  BEGIN
   INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,status)
   VALUES(c,'2026-04-06','2026-04-20','2026-02-01','2027-02-01','aprovada');
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT LIKE 'O período concessivo começa%' THEN RAISE; END IF;
   falhou:=true;
  END;
  IF NOT falhou THEN RAISE EXCEPTION 'Aquisitivo futuro foi aceito.'; END IF;
  -- Também não basta marcar Exceção no cadastro comum.
  falhou:=false;
  BEGIN
   INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,is_excecao,excecao_justificativa,status)
   VALUES(c,'2026-04-06','2026-04-20','2026-02-01','2027-02-01',true,'Teste','aprovada');
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT LIKE 'O período concessivo começa%' THEN RAISE; END IF;
   falhou:=true;
  END;
  IF NOT falhou THEN RAISE EXCEPTION 'Exceção comum ignorou concessivo.'; END IF;
  -- O próprio primeiro dia do concessivo já está liberado.
  INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,status)
  VALUES(c,'2026-02-01','2026-02-15','2025-02-01','2026-02-01','aprovada') RETURNING id INTO fid;
  falhou:=false;
  BEGIN UPDATE public.ferias_ferias SET periodo_aquisitivo_inicio='2026-02-01',periodo_aquisitivo_fim='2027-02-01' WHERE id=fid;
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT LIKE 'O período concessivo começa%' THEN RAISE; END IF;
   falhou:=true;
  END;
  IF NOT falhou THEN RAISE EXCEPTION 'Troca para período futuro foi aceita.'; END IF;
  -- Status e os vínculos parciais legados não interrompem o carregamento.
  UPDATE public.ferias_ferias SET status='concluida' WHERE id=fid;
  INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,status)
  VALUES(c,'2026-09-01','2026-09-15','aprovada');
  -- Antecipação interna usa o período em formação, em seu próprio fluxo.
  INSERT INTO public.ferias_antecipacoes(colaborador_id,data_inicio,data_fim,periodo_inicio,periodo_fim,justificativa,status)
  VALUES(c,'2026-11-01','2026-11-01','2026-02-01','2027-02-01','Teste de antecipação preservada','ativo');
  -- Crédito interno continua permitido e não é confundido com férias oficiais.
  INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,origem,status)
  VALUES(c,'2026-12-01','2026-12-01','2026-02-01','2027-02-01','credito','aprovada');
  SET CONSTRAINTS ALL IMMEDIATE;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'CONCESSIVO_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN RAISE NOTICE 'Concessivo e antecipação aprovados; dados revertidos.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) THEN RAISE EXCEPTION 'Dados de teste persistiram.'; END IF;
END $tests$;
