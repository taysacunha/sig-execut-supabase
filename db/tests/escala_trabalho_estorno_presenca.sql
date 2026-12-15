DO $tests$
DECLARE editor uuid; setor uuid; unidade uuid; c uuid:=gen_random_uuid(); s uuid; a uuid; h uuid; b uuid; falhou boolean;
BEGIN
 BEGIN
 SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
 SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',editor::text,true);
 INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status) VALUES(c,'Teste estorno presença protegido','1990-01-01','2020-01-01',setor,unidade,'ativo');
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[c],'2097-10-30','debito',120,'falta','Teste: dívida de 2h');
 INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','11:00') RETURNING id INTO s;
 a:=public.escala_trabalho_alocar_individual(gen_random_uuid(),s,c);
 PERFORM public.escala_trabalho_confirmar_presenca(gen_random_uuid(),jsonb_build_array(jsonb_build_object('alocacao_id',a,'presenca','presente','horarios',jsonb_build_array(jsonb_build_object('turno','manha','entrada','08:00','saida','11:00')),'minutos_trabalhados',180,'aplicar_sugestao',true,'updated_at',(SELECT updated_at FROM public.escala_trabalho_alocacoes WHERE id=a))),'Teste: aplicação de sugestão');
 SELECT id INTO h FROM public.escala_trabalho_horas WHERE colaborador_id=c AND natureza='credito';
 SELECT id INTO b FROM public.escala_trabalho_baixas WHERE origem_id IN(SELECT id FROM public.escala_trabalho_horas WHERE colaborador_id=c);
 falhou:=false;
 BEGIN PERFORM public.escala_trabalho_estornar_horas(ARRAY[h],'Teste: estorno isolado'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
 IF NOT falhou THEN RAISE EXCEPTION 'Origem vinculada estornada isoladamente'; END IF;
 falhou:=false;
 BEGIN PERFORM public.escala_trabalho_estornar_baixas(ARRAY[b],'Teste: baixa isolada'); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
 IF NOT falhou THEN RAISE EXCEPTION 'Baixa vinculada estornada isoladamente'; END IF;
 PERFORM public.escala_trabalho_desfazer_presenca(ARRAY[a],'Teste: desfazer corretamente');
 IF (SELECT presenca FROM public.escala_trabalho_alocacoes WHERE id=a)<>'pendente' OR (SELECT status FROM public.escala_trabalho_horas WHERE id=h)<>'estornado' OR (SELECT status FROM public.escala_trabalho_baixas WHERE id=b)<>'estornado' OR (SELECT debito_minutos FROM public.escala_trabalho_saldo(c,'2097-11-02'))<>120 THEN RAISE EXCEPTION 'Desfazer presença não restaurou todos os movimentos'; END IF;
 EXECUTE 'RESET ROLE';
 RAISE EXCEPTION 'PRESENCA_PROTEGIDA_OK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN RAISE NOTICE 'Estorno vinculado bloqueado; desfazer presença atômico aprovado; fixtures revertidas'; END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c) THEN RAISE EXCEPTION 'Fixture persistiu'; END IF;
END $tests$;
