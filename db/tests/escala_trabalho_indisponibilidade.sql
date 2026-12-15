-- Additional stage-1 rules. Roll back every fixture, including vacation exceptions.
DO $tests$
DECLARE editor uuid; setor uuid; unidade uuid; c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
 s1 uuid; s2 uuid; grupo uuid; gd uuid; lote uuid; origem uuid; q uuid; a uuid; f uuid; saldo record; falhou boolean; motivo text;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  IF editor IS NULL OR setor IS NULL THEN RAISE EXCEPTION 'Testes requerem editor e setor cadastrados.'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id)
  VALUES(c1,'Teste extra escala A','1990-01-01','2020-01-01',setor,unidade),(c2,'Teste extra escala B','1990-01-01','2020-01-01',setor,unidade),(c3,'Teste extra escala C','1990-01-01','2020-01-01',setor,unidade);
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2096-11-03','bessa','08:00','11:00') RETURNING id INTO s1;
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2096-11-10','bessa','08:00','11:00') RETURNING id INTO s2;
  INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,quinzena2_inicio,quinzena2_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim)
  VALUES(c2,'2096-11-03','2096-11-17','2096-11-18','2096-12-02','2095-01-01','2096-01-01') RETURNING id INTO f;
  INSERT INTO public.ferias_antecipacoes(colaborador_id,data_inicio,data_fim,periodo_inicio,periodo_fim,dias,justificativa)
  VALUES(c3,'2096-11-10','2096-11-11','2096-01-01','2097-01-01',2,'Teste de indisponibilidade por férias antecipadas');
  SET CONSTRAINTS ALL IMMEDIATE;
  EXECUTE 'SET LOCAL ROLE authenticated';
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_individual(gen_random_uuid(),s1,c2); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Alocação individual durante férias foi aceita'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_individual(gen_random_uuid(),s2,c3); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Alocação durante férias antecipadas foi aceita'; END IF;
  FOREACH motivo IN ARRAY ARRAY['atestado_medico','consulta_medica','falta','outros'] LOOP
   PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c2],'2096-11-01','debito',1,motivo,'Teste dos motivos aprovados');
  END LOOP;
  IF (SELECT count(*) FROM public.escala_trabalho_horas WHERE colaborador_id=c2)<>4 THEN RAISE EXCEPTION 'Motivos de débito aprovados não foram aceitos'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c2],'2096-11-01','debito',1,'licenca_maternidade','Categoria não aprovada para horas'); EXCEPTION WHEN check_violation THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Motivo de débito fora da lista foi aceito'; END IF;
  lote:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2096-11-01','credito',300,'hora_extra','Teste: 5 horas extras');
  SELECT id INTO origem FROM public.escala_trabalho_horas WHERE lote_id=lote;
  q:=public.escala_trabalho_preparar_he(gen_random_uuid(),c1,'2096-11-01','2096-11-02',jsonb_build_array(jsonb_build_object('origem_id',origem,'minutos',300,'valor_hora',80,'tarifa_excepcional',true,'justificativa_tarifa','Tarifa excepcional do teste')),'Teste de reserva para pagamento');
  SELECT * INTO saldo FROM public.escala_trabalho_saldo_detalhado(c1,'2096-11-03');
  IF saldo.credito_disponivel_minutos<>0 OR saldo.he_reservada_minutos<>300 OR saldo.saldo_total_minutos<>300 OR saldo.valor_pendente<>400 THEN RAISE EXCEPTION 'Reserva não distinguiu saldo credor de horas disponíveis'; END IF;
  a:=public.escala_trabalho_alocar_individual(gen_random_uuid(),s1,c1);
  IF (SELECT he_reservada_snapshot_minutos FROM public.escala_trabalho_alocacoes WHERE id=a)<>300 OR (SELECT saldo_total_snapshot_minutos FROM public.escala_trabalho_alocacoes WHERE id=a)<>300 THEN RAISE EXCEPTION 'Snapshot não preservou créditos pendentes de pagamento'; END IF;
  PERFORM public.escala_trabalho_atualizar_pagamento(q,'pendente','pago','2096-11-03','Teste: quitação paga');
  SELECT * INTO saldo FROM public.escala_trabalho_saldo_detalhado(c1,'2096-11-03');
  IF saldo.saldo_total_minutos<>0 THEN RAISE EXCEPTION 'Pagamento não zerou o crédito atual'; END IF;
  IF (SELECT saldo_total_snapshot_minutos FROM public.escala_trabalho_alocacoes WHERE id=a)<>300 THEN RAISE EXCEPTION 'Pagamento alterou saldo histórico da escala'; END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.escala_trabalho_grupos(nome) VALUES('Teste grupo individual '||c1::text) RETURNING id INTO grupo;
  INSERT INTO public.escala_trabalho_grupo_membros(grupo_id,colaborador_id) VALUES(grupo,c1);
  INSERT INTO public.escala_trabalho_grupos_dia(grupo_id,sabado_id,dia,nome_snapshot) VALUES(grupo,s1,'2096-11-03','teste') RETURNING id INTO gd;
  falhou:=false;
  BEGIN INSERT INTO public.escala_trabalho_alocacoes(sabado_id,dia,colaborador_id,grupo_dia_id) VALUES(s1,'2096-11-03',c1,gd); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Grupo duplicou colaborador já alocado individualmente'; END IF;
  RAISE EXCEPTION 'ETAPA1_TESTES_EXTRAS_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN RAISE NOTICE 'Férias, férias antecipadas, motivos, reservas e duplicidade grupo/individual: aprovados; dados revertidos.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id IN (c1,c2,c3)) THEN RAISE EXCEPTION 'Dados de teste persistiram'; END IF;
END $tests$;
