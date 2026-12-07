-- Etapa 3: calendário de sábados, alocações, transferências e bloqueios. Fixtures são revertidas pela sentinela.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid;
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid(); c5 uuid:=gen_random_uuid();
 d1 date:='2097-11-02'; d2 date:='2097-11-09';
 gg uuid; gh uuid; b1 uuid; t1 uuid; b2 uuid; gd uuid; gd2 uuid; gd3 uuid; a1 uuid; a2 uuid; a4 uuid; n integer;
 k1 uuid:=gen_random_uuid(); k3 uuid:=gen_random_uuid(); k6 uuid:=gen_random_uuid();
 msg text; falhou boolean; nome text:='Teste calendário '||gen_random_uuid()::text;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  IF editor IS NULL THEN RAISE EXCEPTION 'É necessário um editor autorizado.'; END IF;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status) VALUES
   (c1,'Teste cal A','1990-01-01','2020-01-01',setor,unidade,'ativo'),(c2,'Teste cal B','1990-01-01','2020-01-01',setor,unidade,'ativo'),
   (c3,'Teste cal C','1990-01-01','2020-01-01',setor,unidade,'ativo'),(c4,'Teste cal D','1990-01-01','2020-01-01',setor,unidade,'ativo'),
   (c5,'Teste cal E','1990-01-01','2020-01-01',setor,unidade,'ativo');
  INSERT INTO public.ferias_afastamentos(colaborador_id,motivo,data_inicio,data_fim) VALUES(c5,'atestado_medico',d1,d1);
  EXECUTE 'SET LOCAL ROLE authenticated';
  gg:=public.escala_trabalho_salvar_grupo(NULL,nome||' G','',true,jsonb_build_array(jsonb_build_object('colaborador_id',c1,'is_lider',true),jsonb_build_object('colaborador_id',c2,'is_lider',false),jsonb_build_object('colaborador_id',c5,'is_lider',false)),NULL);
  gh:=public.escala_trabalho_salvar_grupo(NULL,nome||' H','',true,jsonb_build_array(jsonb_build_object('colaborador_id',c3,'is_lider',false)),NULL);
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES(d1,'bessa','08:00','11:00') RETURNING id INTO b1;
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES(d1,'tambau','08:00','12:00') RETURNING id INTO t1;
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES(d2,'bessa','08:00','11:00') RETURNING id INTO b2;

  -- Conferência prévia aponta o afastado e libera os demais
  IF (SELECT count(*) FROM public.escala_trabalho_conferir(b1,ARRAY[c1,c2,c5]) WHERE mensagem IS NULL)<>2
   OR (SELECT impedimento FROM public.escala_trabalho_conferir(b1,ARRAY[c5]))<>'afastamento' THEN RAISE EXCEPTION 'Conferência não apontou o afastamento'; END IF;

  -- Grupo com integrante afastado é bloqueado até o usuário decidir
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_grupo(k1,b1,gg,'{}','{}'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Teste cal E está em afastamento%' THEN RAISE EXCEPTION 'Grupo com afastado foi aceito: %',msg; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_grupos_dia WHERE grupo_id=gg) THEN RAISE EXCEPTION 'Falha deixou grupo parcial'; END IF;

  -- Mantém o grupo sem o afastado e inclui substituto
  gd:=public.escala_trabalho_alocar_grupo(k1,b1,gg,ARRAY[c5],ARRAY[c4]);
  IF public.escala_trabalho_alocar_grupo(k1,b1,gg,ARRAY[c5],ARRAY[c4])<>gd THEN RAISE EXCEPTION 'Alocação de grupo não foi idempotente'; END IF;
  IF (SELECT count(*) FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND status='ativo')<>3 THEN RAISE EXCEPTION 'Grupo deveria ter 3 pessoas'; END IF;
  IF NOT (SELECT lider_snapshot FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND colaborador_id=c1)
   OR (SELECT lider_snapshot FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND colaborador_id=c4) THEN RAISE EXCEPTION 'Liderança do dia incorreta'; END IF;
  SELECT id INTO a1 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND colaborador_id=c1;
  SELECT id INTO a2 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND colaborador_id=c2;
  SELECT id INTO a4 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND colaborador_id=c4;

  -- Mesmo grupo nas duas unidades no mesmo dia
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_grupo(gen_random_uuid(),t1,gg,ARRAY[c5],'{}'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%já está alocado em Bessa%duas unidades%Transferir grupo%' THEN RAISE EXCEPTION 'Grupo duplicado entre unidades: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_grupo(gen_random_uuid(),b1,gg,ARRAY[c5],'{}'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%já está alocado em Bessa neste sábado%' THEN RAISE EXCEPTION 'Grupo duplicado na mesma unidade: %',msg; END IF;

  -- Pessoa já alocada pelo grupo não entra individualmente, na mesma ou em outra unidade
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_pessoas(gen_random_uuid(),t1,ARRAY[c1],NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%já está alocado em Bessa%no grupo%para ir para Tambaú, use Transferir%' THEN RAISE EXCEPTION 'Duplicidade em outra unidade: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_pessoas(gen_random_uuid(),b1,ARRAY[c1],NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%já está alocado em Bessa neste sábado%no grupo%' THEN RAISE EXCEPTION 'Duplicidade na mesma unidade: %',msg; END IF;

  -- Afastado não pode ser alocado individualmente; lote inteiro é rejeitado
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_pessoas(gen_random_uuid(),t1,ARRAY[c3,c5],NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Teste cal E está em afastamento%' OR EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE colaborador_id=c3) THEN RAISE EXCEPTION 'Afastado aceito ou lote parcial: %',msg; END IF;

  -- Individual válido e repetição da mesma operação
  IF public.escala_trabalho_alocar_pessoas(k3,t1,ARRAY[c3],NULL)<>1 OR public.escala_trabalho_alocar_pessoas(k3,t1,ARRAY[c3],NULL)<>0 THEN RAISE EXCEPTION 'Alocação individual não foi idempotente'; END IF;
  -- Grupo H não pode entrar em Bessa com integrante que já está em Tambaú
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_grupo(gen_random_uuid(),b1,gh,'{}','{}'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Teste cal C já está alocado em Tambaú%individualmente%' THEN RAISE EXCEPTION 'Grupo aceitou pessoa já alocada: %',msg; END IF;

  -- Mudança de horário atualiza a duração prevista das alocações sem presença confirmada
  UPDATE public.escala_trabalho_sabados SET hora_fim='11:30' WHERE id=b1;
  IF (SELECT minutos_previstos_snapshot FROM public.escala_trabalho_alocacoes WHERE id=a1)<>210 THEN RAISE EXCEPTION 'Horário não refletiu na alocação'; END IF;

  -- Transferência individual para outra unidade no mesmo dia mantém o registro e o saldo histórico
  IF public.escala_trabalho_transferir_alocacoes(k6,ARRAY[a2],t1,'Reforço')<>1 THEN RAISE EXCEPTION 'Transferência individual falhou'; END IF;
  IF (SELECT (sabado_id,grupo_dia_id IS NULL,minutos_previstos_snapshot,status) FROM public.escala_trabalho_alocacoes WHERE id=a2) IS DISTINCT FROM (t1,true,240,'ativo'::text) THEN RAISE EXCEPTION 'Transferência no mesmo dia incorreta'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_transferir_alocacoes(gen_random_uuid(),ARRAY[a2],t1,NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Transferência para a própria unidade aceita'; END IF;

  -- Saldo fica gravado por sábado: débito lançado depois aparece só na nova alocação
  PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2097-11-04','debito',120,'falta','Teste: 2 horas devidas');
  IF public.escala_trabalho_transferir_alocacoes(gen_random_uuid(),ARRAY[a1],b2,NULL)<>1 THEN RAISE EXCEPTION 'Transferência para outro sábado falhou'; END IF;
  IF (SELECT (status,debito_snapshot_minutos) FROM public.escala_trabalho_alocacoes WHERE id=a1) IS DISTINCT FROM ('cancelado'::text,0) THEN RAISE EXCEPTION 'Alocação antiga perdeu o saldo histórico'; END IF;
  IF (SELECT debito_snapshot_minutos FROM public.escala_trabalho_alocacoes WHERE colaborador_id=c1 AND dia=d2 AND status='ativo')<>120 THEN RAISE EXCEPTION 'Novo sábado não mostrou o saldo atualizado'; END IF;

  -- Transferência do grupo (restou o substituto) para a outra unidade e depois para outro sábado
  gd2:=public.escala_trabalho_transferir_grupo_dia(gen_random_uuid(),gd,t1,NULL);
  IF (SELECT status FROM public.escala_trabalho_grupos_dia WHERE id=gd)<>'cancelado' OR (SELECT (sabado_id,grupo_dia_id) FROM public.escala_trabalho_alocacoes WHERE id=a4) IS DISTINCT FROM (t1,gd2) THEN RAISE EXCEPTION 'Transferência do grupo no mesmo dia incorreta'; END IF;
  gd3:=public.escala_trabalho_transferir_grupo_dia(gen_random_uuid(),gd2,b2,NULL);
  IF (SELECT status FROM public.escala_trabalho_alocacoes WHERE id=a4)<>'cancelado' OR (SELECT count(*) FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd3 AND status='ativo' AND colaborador_id=c4)<>1 THEN RAISE EXCEPTION 'Transferência do grupo para outro sábado incorreta'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_transferir_grupo_dia(gen_random_uuid(),gd,b2,NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Grupo já transferido foi reutilizado'; END IF;

  -- Remoção exige justificativa; grupo sem integrantes é encerrado; registro removido não é reutilizado
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_cancelar_alocacoes(ARRAY(SELECT id FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd3 AND status='ativo'),'  '); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Remoção sem justificativa aceita'; END IF;
  SELECT id INTO a4 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd3 AND status='ativo';
  n:=public.escala_trabalho_cancelar_alocacoes(ARRAY[a4],'Teste de remoção');
  IF n<>1 OR (SELECT status FROM public.escala_trabalho_grupos_dia WHERE id=gd3)<>'cancelado' THEN RAISE EXCEPTION 'Grupo vazio não foi encerrado'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_cancelar_alocacoes(ARRAY[a4],'Teste de remoção'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Alocação removida foi removida de novo'; END IF;
  gd:=public.escala_trabalho_alocar_grupo(gen_random_uuid(),b2,gh,'{}','{}');
  n:=public.escala_trabalho_cancelar_grupo_dia(gd,'Teste de remoção do grupo');
  IF n<>1 OR EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd AND status='ativo') THEN RAISE EXCEPTION 'Remoção do grupo falhou'; END IF;

  -- Escalar não gera horas; gravação direta e usuário sem permissão são bloqueados
  IF (SELECT count(*) FROM public.escala_trabalho_horas WHERE colaborador_id IN(c1,c2,c3,c4,c5))<>1 THEN RAISE EXCEPTION 'Alocação gerou horas automaticamente'; END IF;
  falhou:=false;
  BEGIN UPDATE public.escala_trabalho_alocacoes SET status='cancelado',justificativa='direto' WHERE id=a2; EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Gravação direta de alocação aceita'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=a2 AND acao='UPDATE') THEN RAISE EXCEPTION 'Transferência sem auditoria'; END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_alocar_pessoas(gen_random_uuid(),b2,ARRAY[c2],NULL); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão alocou'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_cancelar_alocacoes(ARRAY[a2],'Sem permissão'); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão removeu'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_conferir(b1,ARRAY[c1]); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão consultou'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'CALENDARIO_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Calendário: grupos, individuais, duplicidades, afastamentos, transferências, remoções, horário, saldos por sábado e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id IN(c1,c2,c3,c4,c5)) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
