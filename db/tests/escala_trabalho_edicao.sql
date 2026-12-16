-- Edição de lançamento no próprio registro: data, horários, dependências, presença, concorrência e permissões. A sentinela reverte todos os fixtures.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid; c1 uuid:=gen_random_uuid();
 l1 uuid; h1 uuid; b1 uuid; sabado uuid; alocacao uuid; operacao uuid; saldo record;
 falhou boolean; msg text; antes int;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  IF editor IS NULL THEN RAISE EXCEPTION 'É necessário um editor autorizado.'; END IF;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c1,'Teste edição de lançamento','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- Erro de data: lançado em 14/12, era 14/11. Mesmo registro, sem estorno.
  l1:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2098-12-14','debito',90,'falta',E'Teste: atraso\nPonto — Manhã: 10:30–12:00');
  SELECT id INTO h1 FROM public.escala_trabalho_horas WHERE lote_id=l1;
  SELECT count(*) INTO antes FROM public.escala_trabalho_horas WHERE colaborador_id=c1;
  IF public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','debito',90,'falta',E'Teste: atraso\nPonto — Manhã: 10:30–12:00')<>h1 THEN RAISE EXCEPTION 'Edição devolveu outro registro'; END IF;
  IF (SELECT (dia,status)::text FROM public.escala_trabalho_horas WHERE id=h1)<>'(2098-11-14,ativo)' OR (SELECT count(*) FROM public.escala_trabalho_horas WHERE colaborador_id=c1)<>antes THEN RAISE EXCEPTION 'Data não foi corrigida no próprio lançamento'; END IF;
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-11-15');
  IF saldo.debito_minutos<>90 THEN RAISE EXCEPTION 'Saldo não acompanha a nova data'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=h1 AND acao='UPDATE' AND dados_anteriores->>'dia'='2098-12-14' AND dados_novos->>'dia'='2098-11-14' AND usuario_id=editor) THEN RAISE EXCEPTION 'Edição sem auditoria do antes e depois'; END IF;

  -- Erro de horário: 10:30–12:00 (1h30) era 10:00–12:00 (2h).
  PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','debito',120,'falta',E'Teste: atraso\nPonto — Manhã: 10:00–12:00');
  IF (SELECT minutos FROM public.escala_trabalho_horas WHERE id=h1)<>120 THEN RAISE EXCEPTION 'Horário não foi corrigido'; END IF;

  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','debito',120,'falta',E'Teste: atraso\nPonto — Manhã: 10:00–12:00'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Nenhum dado%' THEN RAISE EXCEPTION 'Edição sem mudança foi aceita: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,now()-interval '1 day','2098-11-13','debito',120,'falta','Teste: versão antiga'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%alterado por outro usuário%' THEN RAISE EXCEPTION 'Versão desatualizada foi aceita: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','credito',120,'falta','Teste: motivo de outro tipo'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%motivo não corresponde%' THEN RAISE EXCEPTION 'Motivo incompatível foi aceito: %',msg; END IF;

  -- Com baixa de 1h em 20/11: total não fica abaixo do baixado, data não passa da baixa, tipo travado.
  b1:=public.escala_trabalho_compensar(gen_random_uuid(),h1,'2098-11-20',60,'trabalho_sabado','Teste: baixa de 1h');
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','debito',30,'falta','Teste: abaixo do baixado'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%não podem ficar menores%' THEN RAISE EXCEPTION 'Total abaixo do baixado foi aceito: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-21','debito',120,'falta','Teste: data depois da baixa'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%posterior à primeira baixa%' THEN RAISE EXCEPTION 'Data posterior à baixa foi aceita: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-14','credito',120,'hora_extra','Teste: trocar tipo com baixa'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%tipo não pode ser alterado%' THEN RAISE EXCEPTION 'Tipo foi trocado com baixa ativa: %',msg; END IF;
  PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-10','debito',180,'falta','Teste: 3h com baixa de 1h');
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-11-21');
  IF saldo.debito_minutos<>120 OR (SELECT status FROM public.escala_trabalho_baixas WHERE id=b1)<>'ativo' THEN RAISE EXCEPTION 'Edição com baixa não preservou a baixa (3h - 1h = 2h)'; END IF;

  -- A porta da edição fecha ao final: alteração direta continua barrada.
  IF coalesce(current_setting('escala_trabalho.edicao_horas',true),'')='on' THEN RAISE EXCEPTION 'Permissão de edição ficou aberta após a chamada'; END IF;
  EXECUTE 'RESET ROLE';
  falhou:=false;
  BEGIN UPDATE public.escala_trabalho_horas SET minutos=999 WHERE id=h1; EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Alteração direta fora da edição foi aceita'; END IF;

  -- Lançamento vindo da presença do sábado não é editado por aqui.
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','11:00') RETURNING id INTO sabado;
  EXECUTE 'SET LOCAL ROLE authenticated';
  alocacao:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c1);
  EXECUTE 'RESET ROLE';
  INSERT INTO public.escala_trabalho_presenca_operacoes(chave_operacao,descricao,dados) VALUES(gen_random_uuid(),'Teste: vínculo de presença','[]') RETURNING id INTO operacao;
  INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) VALUES(operacao,alocacao,'lote',l1);
  EXECUTE 'SET LOCAL ROLE authenticated';
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h1),'2098-11-09','debito',180,'falta','Teste: origem da presença'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Desfaça a presença%' THEN RAISE EXCEPTION 'Origem da presença foi editada: %',msg; END IF;

  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_editar_horas(h1,now(),'2098-11-09','debito',180,'falta','Teste: sem permissão'); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão editou lançamento'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'EDICAO_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Edição de lançamento: data, horários, dependências, presença, auditoria e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c1) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
