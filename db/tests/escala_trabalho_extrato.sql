-- Etapa 5: correções por substituição, dependências, concorrência e permissões. A sentinela reverte todos os fixtures.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid; c1 uuid:=gen_random_uuid();
 l1 uuid; l2 uuid; h1 uuid; h2 uuid; novo_h uuid; b1 uuid; novo_b uuid;
 sabado uuid; alocacao uuid; operacao uuid; saldo record;
 esperado timestamptz; falhou boolean; msg text;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  IF editor IS NULL THEN RAISE EXCEPTION 'É necessário um editor autorizado.'; END IF;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c1,'Teste extrato e correções','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';

  l1:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2098-11-18','debito',480,'falta','Teste: lançamento original de 8h');
  SELECT id,updated_at INTO h1,esperado FROM public.escala_trabalho_horas WHERE lote_id=l1;
  novo_h:=public.escala_trabalho_substituir_horas(h1,esperado,'2098-11-18','debito',360,'falta','Teste: lançamento corrigido para 6h','Teste: duração informada incorretamente');
  IF (SELECT status FROM public.escala_trabalho_horas WHERE id=h1)<>'estornado' OR (SELECT minutos FROM public.escala_trabalho_horas WHERE id=novo_h)<>360 THEN RAISE EXCEPTION 'Substituição do lançamento falhou'; END IF;
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-11-19');
  IF saldo.debito_minutos<>360 THEN RAISE EXCEPTION 'Correção não resultou em 6h devidas'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=h1 AND acao='UPDATE') OR NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=novo_h AND acao='INSERT') THEN RAISE EXCEPTION 'Correção sem auditoria completa'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_horas(h1,esperado,'2098-11-18','debito',300,'falta','Teste: reutilizar original','Teste: original estornado'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Original estornado foi corrigido novamente'; END IF;

  l2:=public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2098-11-18','debito',480,'falta','Teste: segunda origem de 8h');
  SELECT id INTO h2 FROM public.escala_trabalho_horas WHERE lote_id=l2;
  b1:=public.escala_trabalho_compensar(gen_random_uuid(),h2,'2098-11-19',120,'trabalho_sabado','Teste: baixa original de 2h');
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_horas(h2,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=h2),'2098-11-18','debito',240,'falta','Teste: origem com dependência','Teste: correção bloqueada'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%possui baixas ou pagamentos ativos%' THEN RAISE EXCEPTION 'Origem com baixa ativa foi alterada: %',msg; END IF;

  novo_b:=public.escala_trabalho_substituir_baixa(b1,(SELECT updated_at FROM public.escala_trabalho_baixas WHERE id=b1),'2098-11-19',60,'trabalho_sabado','Teste: baixa corrigida para 1h','Teste: compensação digitada a maior');
  IF (SELECT status FROM public.escala_trabalho_baixas WHERE id=b1)<>'estornado' OR (SELECT minutos FROM public.escala_trabalho_baixas WHERE id=novo_b)<>60 THEN RAISE EXCEPTION 'Substituição da baixa falhou'; END IF;
  SELECT * INTO saldo FROM public.escala_trabalho_saldo(c1,'2098-11-20');
  IF saldo.debito_minutos<>780 THEN RAISE EXCEPTION 'Saldos após correção deveriam totalizar 13h (6h + 8h - 1h)'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_baixa(novo_b,(SELECT updated_at FROM public.escala_trabalho_baixas WHERE id=novo_b),'2098-11-19',481,'trabalho_sabado','Teste: exceder saldo','Teste: saldo insuficiente'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou OR (SELECT status FROM public.escala_trabalho_baixas WHERE id=novo_b)<>'ativo' THEN RAISE EXCEPTION 'Correção acima do saldo não foi revertida atomicamente'; END IF;

  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','11:00') RETURNING id INTO sabado;
  alocacao:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c1);
  EXECUTE 'RESET ROLE';
  INSERT INTO public.escala_trabalho_presenca_operacoes(chave_operacao,descricao,dados) VALUES(gen_random_uuid(),'Teste: vínculo de presença','[]') RETURNING id INTO operacao;
  INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) VALUES
   (operacao,alocacao,'lote',(SELECT lote_id FROM public.escala_trabalho_horas WHERE id=novo_h)),
   (operacao,alocacao,'baixa',novo_b);
  EXECUTE 'SET LOCAL ROLE authenticated';
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_horas(novo_h,(SELECT updated_at FROM public.escala_trabalho_horas WHERE id=novo_h),'2098-11-18','debito',300,'falta','Teste: origem da presença','Teste: vínculo de presença'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Desfaça a presença%' THEN RAISE EXCEPTION 'Origem vinculada à presença foi alterada: %',msg; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_baixa(novo_b,(SELECT updated_at FROM public.escala_trabalho_baixas WHERE id=novo_b),'2098-11-19',30,'trabalho_sabado','Teste: baixa da presença','Teste: vínculo de presença'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Desfaça a presença%' THEN RAISE EXCEPTION 'Baixa vinculada à presença foi alterada: %',msg; END IF;

  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_substituir_horas(novo_h,now(),'2098-11-18','debito',300,'falta','Teste: sem permissão','Teste: sem permissão'); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão corrigiu lançamento'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'EXTRATO_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Extrato: substituições, saldos, atomicidade, auditoria, dependências de presença e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c1) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
