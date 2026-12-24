-- Lançamento e edição com permissões reais; todos os dados são revertidos.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid; c uuid := gen_random_uuid();
 lote uuid; origem uuid; atualizado timestamptz; falhou boolean;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' AND public.conta_ativa(user_id) LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  IF editor IS NULL OR setor IS NULL THEN RAISE EXCEPTION 'Editor ativo e setor são necessários.'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c,'Teste motivo compensação','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';
  lote := public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c],'2096-11-01','debito',40,'compensacao','Teste compensação de 40 minutos');
  SELECT id,updated_at INTO origem,atualizado FROM public.escala_trabalho_horas WHERE lote_id=lote;
  IF origem IS NULL THEN RAISE EXCEPTION 'Compensação não foi gravada.'; END IF;
  PERFORM public.escala_trabalho_editar_horas(origem,atualizado,'2096-11-02','debito',45,'compensacao','Teste edição da compensação');
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE id=origem AND motivo='compensacao' AND minutos=45 AND dia='2096-11-02') THEN RAISE EXCEPTION 'Edição de compensação falhou.'; END IF;
  falhou:=false;
  BEGIN
   PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c],'2096-11-01','debito',40,'atestado_medico','Atestado não deve gerar débito');
  EXCEPTION WHEN check_violation THEN falhou:=true;
  END;
  IF NOT falhou THEN RAISE EXCEPTION 'Atestado médico aceito como dívida.'; END IF;
  SELECT updated_at INTO atualizado FROM public.escala_trabalho_horas WHERE id=origem;
  falhou:=false;
  BEGIN
   PERFORM public.escala_trabalho_editar_horas(origem,atualizado,'2096-11-02','debito',45,'atestado_medico','Atestado não deve gerar débito');
  EXCEPTION WHEN raise_exception THEN falhou:=true;
  END;
  IF NOT falhou THEN RAISE EXCEPTION 'Edição aceitou atestado como dívida.'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'MOTIVO_COMPENSACAO_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Compensação aceita no lançamento e na edição; atestado recusado; dados revertidos.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) THEN RAISE EXCEPTION 'Dados de teste persistiram.'; END IF;
END $tests$;