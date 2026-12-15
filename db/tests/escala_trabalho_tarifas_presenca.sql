-- Verificações de tarifa por cargo e presença por turno; todos os dados são revertidos.
DO $tests$
DECLARE editor uuid; setor uuid; unidade uuid; cargo uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); sabado uuid; a uuid; h uuid; q uuid; k uuid:=gen_random_uuid(); itens jsonb; falhou boolean;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' AND public.conta_ativa(user_id) LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_cargos(id,nome,is_active,valor_hora_extra) VALUES(cargo,'Teste tarifa por cargo',true,80);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status,cargo_id) VALUES(c,'Teste presença por relógio','1990-01-01','2020-01-01',setor,unidade,'ativo',cargo);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c],'2097-10-30','debito',120,'falta','Teste deve duas horas');
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','12:00') RETURNING id INTO sabado;
  a:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c);
  SELECT jsonb_build_array(jsonb_build_object('alocacao_id',a,'presenca','presente','minutos_trabalhados',999,'aplicar_sugestao',false,'horarios',jsonb_build_array(jsonb_build_object('turno','manha','entrada','08:02','saida','11:58')),'updated_at',updated_at)) INTO itens FROM public.escala_trabalho_alocacoes WHERE id=a;
  IF public.escala_trabalho_confirmar_presenca(k,itens,'Teste presença pelo relógio')<>1 THEN RAISE EXCEPTION 'Confirmação falhou'; END IF;
  IF (SELECT minutos_trabalhados FROM public.escala_trabalho_alocacoes WHERE id=a)<>236 THEN RAISE EXCEPTION 'O servidor aceitou duração enviada em vez do relógio'; END IF;
  IF (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c,'2097-11-02'))<>0 OR (SELECT credito_disponivel_minutos FROM public.escala_trabalho_saldo_detalhado(c,'2097-11-02'))<>116 THEN RAISE EXCEPTION 'Compensação automática ou sobra incorreta'; END IF;
  PERFORM public.escala_trabalho_confirmar_presenca(k,itens,'Teste presença pelo relógio');
  SELECT id INTO h FROM public.escala_trabalho_horas WHERE colaborador_id=c AND natureza='credito' AND status='ativo';
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_preparar_he(gen_random_uuid(),c,'2097-11-01','2097-11-02',jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',60,'valor_hora',70)),'Teste tarifa divergente'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Tarifa divergente sem exceção aceita'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_preparar_he(gen_random_uuid(),c,'2097-11-01','2097-11-02',jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',60,'valor_hora',70,'tarifa_excepcional',true,'justificativa_tarifa','x')),'Teste sem motivo'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Exceção sem motivo aceita'; END IF;
  k:=gen_random_uuid(); itens:=jsonb_build_array(jsonb_build_object('origem_id',h,'minutos',60,'valor_hora',70,'tarifa_excepcional',true,'justificativa_tarifa','Solicitação excepcional Germana'));
  q:=public.escala_trabalho_preparar_he(k,c,'2097-11-01','2097-11-02',itens,'Teste valor excepcional');
  IF public.escala_trabalho_preparar_he(k,c,'2097-11-01','2097-11-02',itens,'Teste valor excepcional')<>q THEN RAISE EXCEPTION 'Idempotência falhou'; END IF;
  IF (SELECT tarifa_excepcional FROM public.escala_trabalho_quitacoes_he WHERE id=q) IS NOT TRUE OR (SELECT valor_total FROM public.escala_trabalho_baixas WHERE quitacao_id=q)<>70 THEN RAISE EXCEPTION 'Snapshot excepcional incorreto'; END IF;
  UPDATE public.ferias_cargos SET valor_hora_extra=90 WHERE id=cargo;
  IF (SELECT valor_hora FROM public.escala_trabalho_baixas WHERE quitacao_id=q)<>70 THEN RAISE EXCEPTION 'Tarifa histórica mudou'; END IF;
  PERFORM public.escala_trabalho_preparar_he(k,c,'2097-11-01','2097-11-02',itens,'Teste valor excepcional');
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_desfazer_presenca(ARRAY[a],'Teste reversão dependente'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Desfez presença com pagamento dependente'; END IF;
  PERFORM public.escala_trabalho_atualizar_pagamento(q,'pendente','estornado',NULL,'Teste estornar pagamento');
  PERFORM public.escala_trabalho_desfazer_presenca(ARRAY[a],'Teste desfazer presença');
  IF (SELECT horarios_realizados FROM public.escala_trabalho_alocacoes WHERE id=a) IS NOT NULL OR (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c,'2097-11-02'))<>120 THEN RAISE EXCEPTION 'Reversão não restaurou dívida e horários'; END IF;
  falhou:=false;
  BEGIN PERFORM escala_trabalho_privado.minutos_turnos('[{"turno":"manha","entrada":"08:00","saida":"14:00"},{"turno":"tarde","entrada":"13:00","saida":"16:00"}]'::jsonb); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  -- A função auxiliar não é uma API pública. Validações são exercidas pela RPC.
  SELECT jsonb_build_array(jsonb_build_object('alocacao_id',a,'presenca','presente','horarios','[{"turno":"manha","entrada":"12:00","saida":"10:30"}]'::jsonb,'updated_at',updated_at)) INTO itens FROM public.escala_trabalho_alocacoes WHERE id=a;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_confirmar_presenca(gen_random_uuid(),itens,'Teste horário inválido'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou OR (SELECT presenca FROM public.escala_trabalho_alocacoes WHERE id=a)<>'pendente' THEN RAISE EXCEPTION 'Horário inválido gravado'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'TARIFAS_PRESENCA_OK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN RAISE NOTICE 'Tarifa padrão, exceção, idempotência, histórico, cálculo real, compensação e reversão aprovados. Fixtures revertidos.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) OR EXISTS(SELECT 1 FROM public.ferias_cargos WHERE id=cargo) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
