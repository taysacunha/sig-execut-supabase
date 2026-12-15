-- Etapa 4: presença, sugestões, lançamentos vinculados e desfazimento. A sentinela reverte todos os fixtures.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid; sabado uuid; chave uuid:=gen_random_uuid();
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
 a1 uuid; a2 uuid; a3 uuid; credito uuid; externa uuid; itens jsonb; msg text; falhou boolean; n integer;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  IF editor IS NULL THEN RAISE EXCEPTION 'É necessário um editor autorizado.'; END IF;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status) VALUES
   (c1,'Teste presença A','1990-01-01','2020-01-01',setor,unidade,'ativo'),
   (c2,'Teste presença B','1990-01-01','2020-01-01',setor,unidade,'ativo'),
   (c3,'Teste presença C','1990-01-01','2020-01-01',setor,unidade,'ativo');
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c1],'2097-10-30','debito',120,'falta','Teste: deve 2h');
  PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c2],'2097-10-30','debito',240,'falta','Teste: deve 4h');
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','11:00') RETURNING id INTO sabado;
  a1:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c1);
  a2:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c2);
  a3:=public.escala_trabalho_alocar_individual(gen_random_uuid(),sabado,c3);
  SELECT jsonb_agg(jsonb_build_object('alocacao_id',a.id,'presenca',CASE WHEN a.id=a3 THEN 'ausente' ELSE 'presente' END,'horarios',jsonb_build_array(jsonb_build_object('turno','manha','entrada','08:00','saida','11:00')),'minutos_trabalhados',CASE WHEN a.id=a3 THEN 0 ELSE 180 END,'aplicar_sugestao',a.id<>a3,'updated_at',a.updated_at) ORDER BY a.id) INTO itens
  FROM public.escala_trabalho_alocacoes a WHERE a.id IN(a1,a2,a3);
  n:=public.escala_trabalho_confirmar_presenca(chave,itens,'Teste: conferência de três pessoas');
  IF n<>3 THEN RAISE EXCEPTION 'Quantidade de presenças incorreta'; END IF;
  IF (SELECT presenca FROM public.escala_trabalho_alocacoes WHERE id=a1)<>'presente' OR (SELECT minutos_trabalhados FROM public.escala_trabalho_alocacoes WHERE id=a1)<>180 OR (SELECT presenca FROM public.escala_trabalho_alocacoes WHERE id=a3)<>'ausente' THEN RAISE EXCEPTION 'Presenças não foram gravadas'; END IF;
  IF (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c1,'2097-11-02'))<>0 OR (SELECT credito_disponivel_minutos FROM public.escala_trabalho_saldo_detalhado(c1,'2097-11-02'))<>60 THEN RAISE EXCEPTION '2h de dívida + 3h trabalhadas deveriam gerar 1h extra'; END IF;
  IF (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c2,'2097-11-02'))<>60 OR (SELECT credito_disponivel_minutos FROM public.escala_trabalho_saldo_detalhado(c2,'2097-11-02'))<>0 THEN RAISE EXCEPTION '4h de dívida + 3h trabalhadas deveriam deixar 1h devida'; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE colaborador_id=c3) THEN RAISE EXCEPTION 'Ausência gerou débito automaticamente'; END IF;
  SELECT h.id INTO credito FROM public.escala_trabalho_horas h JOIN public.escala_trabalho_presenca_vinculos v ON v.registro_id=h.lote_id AND v.tipo='lote' WHERE h.colaborador_id=c1 AND h.natureza='credito' AND h.status='ativo';
  IF credito IS NULL OR (SELECT count(*) FROM public.escala_trabalho_presenca_vinculos WHERE alocacao_id=a1 AND status='ativo')<>3 THEN RAISE EXCEPTION 'Vínculos da presença A incorretos'; END IF;
  n:=public.escala_trabalho_confirmar_presenca(chave,itens,'Teste: conferência de três pessoas');
  IF n<>3 OR (SELECT count(*) FROM public.escala_trabalho_horas WHERE colaborador_id=c1 AND natureza='credito')<>1 THEN RAISE EXCEPTION 'Repetição da conferência duplicou horas'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_confirmar_presenca(chave,jsonb_set(itens,'{0,minutos_trabalhados}','179'),'Teste: conferência de três pessoas'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Mesma chave aceitou conteúdo diferente'; END IF;

  -- Um crédito usado depois impede desfazer a presença até a dependência ser estornada.
  externa:=public.escala_trabalho_compensar(gen_random_uuid(),credito,'2097-11-03',30,'folga','Teste: uso posterior de 30min');
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_desfazer_presenca(ARRAY[a1],'Teste: desfazer com dependência'); EXCEPTION WHEN raise_exception THEN falhou:=true; msg:=SQLERRM; END;
  IF NOT falhou OR msg NOT LIKE '%Desfaça primeiro as compensações ou pagamentos%' THEN RAISE EXCEPTION 'Presença com crédito utilizado foi desfeita: %',msg; END IF;
  PERFORM public.escala_trabalho_estornar_baixas(ARRAY[externa],'Teste: desfazer uso posterior');
  IF public.escala_trabalho_desfazer_presenca(ARRAY[a1],'Teste: desfazer presença A')<>1 THEN RAISE EXCEPTION 'Desfazimento A falhou'; END IF;
  IF (SELECT presenca FROM public.escala_trabalho_alocacoes WHERE id=a1)<>'pendente' OR (SELECT minutos_trabalhados FROM public.escala_trabalho_alocacoes WHERE id=a1) IS NOT NULL THEN RAISE EXCEPTION 'Presença A não voltou a pendente'; END IF;
  IF (SELECT status FROM public.escala_trabalho_horas WHERE id=credito)<>'estornado' OR (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c1,'2097-11-02'))<>120 THEN RAISE EXCEPTION 'Desfazer A não restaurou a dívida e estornou o crédito'; END IF;
  IF public.escala_trabalho_desfazer_presenca(ARRAY[a2,a3],'Teste: desfazer demais presenças')<>2 THEN RAISE EXCEPTION 'Desfazimento em lote falhou'; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE id IN(a1,a2,a3) AND presenca<>'pendente') OR EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v JOIN public.escala_trabalho_presenca_operacoes o ON o.id=v.operacao_id WHERE o.chave_operacao=chave AND v.status='ativo') THEN RAISE EXCEPTION 'Vínculos ou presenças continuaram ativos'; END IF;
  IF (SELECT status FROM public.escala_trabalho_presenca_operacoes WHERE chave_operacao=chave)<>'estornado' OR (SELECT debito_minutos FROM public.escala_trabalho_saldo_detalhado(c2,'2097-11-02'))<>240 THEN RAISE EXCEPTION 'Operação ou saldo B não foi restaurado'; END IF;

  falhou:=false;
  BEGIN INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) SELECT o.id,a1,'presenca',a1 FROM public.escala_trabalho_presenca_operacoes o WHERE o.chave_operacao=chave; EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Gravação direta de vínculo aceita'; END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_confirmar_presenca(gen_random_uuid(),itens,'Sem permissão'); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão confirmou presença'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PRESENCA_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Presença: sugestões, créditos, baixas, idempotência, dependências, desfazimento e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id IN(c1,c2,c3)) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;
