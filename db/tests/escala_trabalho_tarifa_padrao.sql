-- Tarifa padrão, falta de tarifa e exceção; fixtures sempre revertidas.
DO $tests$
DECLARE editor uuid; setor uuid; unidade uuid; cargo uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); lote uuid; h uuid; q uuid; k uuid:=gen_random_uuid(); itens jsonb; falhou boolean;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' AND public.conta_ativa(user_id) LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true); PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_cargos(id,nome,is_active,valor_hora_extra) VALUES(cargo,'Teste tarifa padrão',true,80);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status,cargo_id) VALUES(c,'Teste tarifa padrão','1990-01-01','2020-01-01',setor,unidade,'ativo',cargo);
  EXECUTE 'SET LOCAL ROLE authenticated';
  lote:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c],'2097-11-02','credito',300,'hora_extra','Teste crédito tarifa');
  SELECT id INTO h FROM public.escala_trabalho_horas WHERE lote_id=lote;
  itens:=jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',120,'valor_hora',80));
  q:=public.escala_trabalho_preparar_he(k,c,'2097-11-01','2097-11-02',itens,'Teste tarifa padrão');
  IF (SELECT valor_total FROM public.escala_trabalho_baixas WHERE quitacao_id=q)<>160 OR (SELECT cargo_nome_snapshot FROM public.escala_trabalho_quitacoes_he WHERE id=q)<>'Teste tarifa padrão' THEN RAISE EXCEPTION 'Tarifa padrão ou cargo não preservados'; END IF;
  UPDATE public.ferias_cargos SET valor_hora_extra=90 WHERE id=cargo;
  IF public.escala_trabalho_preparar_he(k,c,'2097-11-01','2097-11-02',itens,'Teste tarifa padrão')<>q THEN RAISE EXCEPTION 'Reenvio após mudança de tarifa falhou'; END IF;
  IF (SELECT valor_total FROM public.escala_trabalho_baixas WHERE quitacao_id=q)<>160 THEN RAISE EXCEPTION 'Pagamento histórico recalculado'; END IF;
  UPDATE public.ferias_cargos SET valor_hora_extra=NULL WHERE id=cargo;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_preparar_he(gen_random_uuid(),c,'2097-11-01','2097-11-02',jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',60,'valor_hora',70)),'Teste sem tarifa'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Sem tarifa aceitou valor sem exceção'; END IF;
  q:=public.escala_trabalho_preparar_he(gen_random_uuid(),c,'2097-11-01','2097-11-02',jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',60,'valor_hora',70,'tarifa_excepcional',true,'justificativa_tarifa','Exceção na ausência de tarifa')),'Teste exceção sem tarifa');
  IF (SELECT valor_total FROM public.escala_trabalho_baixas WHERE quitacao_id=q)<>70 THEN RAISE EXCEPTION 'Exceção sem padrão falhou'; END IF;
  EXECUTE 'RESET ROLE'; RAISE EXCEPTION 'TARIFA_PADRAO_OK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN RAISE NOTICE 'Tarifa padrão, histórico, idempotência após mudança e exceção sem tarifa aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
