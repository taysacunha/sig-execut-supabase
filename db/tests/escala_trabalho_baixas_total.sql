-- Baixas consolidadas, abatimento bilateral e exclusão definitiva: fixtures sempre revertidas.
DO $tests$
DECLARE
 editor uuid; super_id uuid; setor uuid; unidade uuid; c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
 l1 uuid; l2 uuid; ld uuid; h1 uuid; h2 uuid; hd uuid; q uuid; chave uuid; b1 uuid; sabado uuid; a1 uuid; a2 uuid;
 falhou boolean; n integer; antes integer; saldo record; res jsonb;
BEGIN
 BEGIN
  SELECT user_id INTO super_id FROM public.user_roles WHERE role='super_admin' AND public.conta_ativa(user_id) LIMIT 1;
  IF super_id IS NULL THEN RAISE EXCEPTION 'É necessário um superadmin ativo para a suíte'; END IF;
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit'
   AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=system_access.user_id AND r.role='super_admin') LIMIT 1;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',super_id,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',super_id::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status) VALUES
   (c1,'Teste baixas total A','1990-01-01','2020-01-01',setor,unidade,'ativo'),
   (c2,'Teste baixas total B','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';
  l1:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1,c2],'2098-12-05','credito',180,'trabalho_sabado','Teste: crédito compartilhado');
  SELECT id INTO h1 FROM public.escala_trabalho_horas WHERE lote_id=l1 AND colaborador_id=c1;
  l2:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2098-12-11','credito',120,'hora_extra','Teste: segunda origem');
  SELECT id INTO h2 FROM public.escala_trabalho_horas WHERE lote_id=l2;
  ld:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2098-12-11','debito',180,'falta','Teste: débito');
  SELECT id INTO hd FROM public.escala_trabalho_horas WHERE lote_id=ld;

  chave:=gen_random_uuid();
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(chave,c1,'abatimento',null,'2098-12-12',240,'abatimento','Teste: saldo insuficiente',ARRAY[h1,h2,hd]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou OR EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave) THEN RAISE EXCEPTION 'Abatimento insuficiente deixou baixa parcial'; END IF;

  chave:=gen_random_uuid();
  n:=public.escala_trabalho_baixar_total(chave,c1,'credito',null,'2098-12-12',240,'folga','Teste: total de 4h',ARRAY[h1,h2]);
  IF n<>2 OR (SELECT sum(minutos) FROM public.escala_trabalho_baixas WHERE origem_id=h1 AND status='ativo')<>180
   OR (SELECT sum(minutos) FROM public.escala_trabalho_baixas WHERE origem_id=h2 AND status='ativo')<>60 THEN RAISE EXCEPTION 'Distribuição por origem incorreta'; END IF;
  n:=public.escala_trabalho_baixar_total(chave,c1,'credito',null,'2098-12-12',240,'folga','Teste: total de 4h',ARRAY[h1,h2]);
  IF n<>2 OR (SELECT count(*) FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave)<>2 THEN RAISE EXCEPTION 'Reenvio duplicou a baixa'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(chave,c1,'credito',null,'2098-12-12',180,'folga','Teste: total de 4h',ARRAY[h1,h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Chave aceita quantidade diferente'; END IF;
  SELECT id INTO b1 FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave LIMIT 1;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_baixa(b1,(SELECT updated_at FROM public.escala_trabalho_baixas WHERE id=b1),'2098-12-12',60,'folga','Teste: modificar parte','Teste: alteração de parte'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Correção parcial de operação em conjunto permitida'; END IF;
  PERFORM public.escala_trabalho_estornar_baixas(ARRAY[b1],'Teste: desfazer o conjunto');
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave AND status='ativo') THEN RAISE EXCEPTION 'Estorno deixou parte ativa'; END IF;
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-12-12');
  IF saldo.credito_minutos<>300 OR saldo.debito_minutos<>180 THEN RAISE EXCEPTION 'Estorno não devolveu o saldo'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(chave,c1,'credito',null,'2098-12-12',240,'folga','Teste: total de 4h',ARRAY[h1,h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Operação estornada reutilizada'; END IF;

  -- Seleção individual/período não pode consumir origens fora da lista ou futuras.
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(gen_random_uuid(),c1,'credito',h2,'2098-12-12',180,'folga','Teste: origem individual',ARRAY[h1,h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Baixa individual consumiu outra origem'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(gen_random_uuid(),c1,'credito',null,'2098-12-12',180,'folga','Teste: período limitado',ARRAY[h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Baixa consumiu fora do período selecionado'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(gen_random_uuid(),c1,'credito',null,'2098-12-05',240,'folga','Teste: origem futura',ARRAY[h1,h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Baixa consumiu lançamento futuro'; END IF;

  chave:=gen_random_uuid();
  PERFORM public.escala_trabalho_baixar_total(chave,c1,'abatimento',null,'2098-12-12',180,'abatimento','Teste: abatimento dos dois lados',ARRAY[h1,h2,hd]);
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-12-12');
  IF saldo.credito_minutos<>120 OR saldo.debito_minutos<>0 THEN RAISE EXCEPTION 'Abatimento não consumiu os dois lados'; END IF;
  SELECT id INTO b1 FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave AND origem_id=hd;
  PERFORM public.escala_trabalho_estornar_baixas(ARRAY[b1],'Teste: devolver os dois lados');
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-12-12');
  IF saldo.credito_minutos<>300 OR saldo.debito_minutos<>180 THEN RAISE EXCEPTION 'Estorno bilateral incorreto'; END IF;

  chave:=gen_random_uuid();
  PERFORM public.escala_trabalho_baixar_total(chave,c1,'debito',null,'2098-12-12',60,'desconto_folha','Teste: desconto manual',ARRAY[hd]);
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE grupo_baixa_id=chave AND motivo='desconto_folha' AND minutos=60) THEN RAISE EXCEPTION 'Desconto manual não registrado'; END IF;

  q:=public.escala_trabalho_preparar_he(gen_random_uuid(),c1,'2098-12-01','2098-12-12',jsonb_build_array(jsonb_build_object('origem_id',h2,'minutos',120,'valor_hora',80,'tarifa_excepcional',true,'justificativa_tarifa','Tarifa excepcional do teste')),'Teste: pagamento reservado');
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_baixar_total(gen_random_uuid(),c1,'credito',null,'2098-12-12',240,'folga','Teste: reuso de pagamento',ARRAY[h1,h2]); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Horas reservadas utilizadas de novo'; END IF;
  PERFORM public.escala_trabalho_atualizar_pagamento(q,'pendente','pago','2098-12-12','Teste: pago');

  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2098-12-06','bessa','08:00','11:00') RETURNING id INTO sabado;
  a1:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c1);
  a2:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c2);
  PERFORM public.escala_trabalho_confirmar_presenca(gen_random_uuid(),jsonb_build_array(
    jsonb_build_object('alocacao_id',a1,'presenca','presente','horarios',jsonb_build_array(jsonb_build_object('turno','manha','entrada','08:00','saida','11:00')),'minutos_trabalhados',180,'aplicar_sugestao',false,'updated_at',(SELECT updated_at FROM public.escala_trabalho_alocacoes WHERE id=a1)),
    jsonb_build_object('alocacao_id',a2,'presenca','presente','horarios',jsonb_build_array(jsonb_build_object('turno','manha','entrada','08:00','saida','11:00')),'minutos_trabalhados',180,'aplicar_sugestao',false,'updated_at',(SELECT updated_at FROM public.escala_trabalho_alocacoes WHERE id=a2))),'Teste: presença compartilhada');

  PERFORM set_config('request.jwt.claim.sub',coalesce(editor,gen_random_uuid())::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_excluir_definitivo(c1,'Teste: exclusão por editor'); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Não superadmin excluiu registros'; END IF;
  PERFORM set_config('request.jwt.claim.sub',super_id::text,true);
  falhou:=false;
  BEGIN DELETE FROM public.escala_trabalho_horas WHERE id=h1; EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Exclusão direta liberada'; END IF;
  res:=public.escala_trabalho_excluir_definitivo(c1,'Teste: limpar todos os registros');
  IF (res->>'lancamentos')::integer<>4 OR (res->>'pagamentos')::integer<>1 OR (res->>'escalas')::integer<>1 THEN RAISE EXCEPTION 'Resumo de exclusão incorreto: %',res; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE colaborador_id=c1) OR EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE origem_id=ANY(ARRAY[h1,h2,hd]))
   OR EXISTS(SELECT 1 FROM public.escala_trabalho_quitacoes_he WHERE colaborador_id=c1) OR EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE colaborador_id=c1)
   OR EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos WHERE alocacao_id=a1) THEN RAISE EXCEPTION 'Exclusão deixou dependências'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c1) OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_lotes WHERE id=l1)
   OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE lote_id=l1 AND colaborador_id=c2)
   OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE id=a2 AND presenca='presente')
   OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos WHERE alocacao_id=a2) THEN RAISE EXCEPTION 'Exclusão afetou cadastro ou outro colaborador'; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=ANY(ARRAY[h1,h2,hd,q,a1])) OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=c1 AND tabela='exclusao_definitiva') THEN RAISE EXCEPTION 'Auditoria da exclusão incorreta'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'BAIXAS_TOTAL_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Baixas em conjunto, idempotência, seleção, saldo bilateral, estornos, reserva, exclusão, isolamento e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=ANY(ARRAY[c1,c2])) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
