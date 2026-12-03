ALTER TABLE public.ferias_ferias DROP CONSTRAINT ferias_ferias_origem_check;
ALTER TABLE public.ferias_ferias ADD CONSTRAINT ferias_ferias_origem_check CHECK(origem IN ('manual','formulario_anual','credito'));
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_usar_creditos';
 d:=replace(d,'p_quinzena NOT IN (1,2)','(p_quinzena IS NULL OR p_quinzena NOT IN (1,2))'); EXECUTE d;
END $$;
DO $$ DECLARE cid uuid; credito uuid; destino uuid; bloqueou boolean;
BEGIN
 BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"c5c345c1-47fe-402b-a740-dfffaf9923f5","role":"authenticated"}',true);
 INSERT INTO public.ferias_colaboradores(nome,data_nascimento,data_admissao,setor_titular_id,status) VALUES('__TESTE_CREDITO_ATOMICO__','1990-01-01','2026-02-10',(SELECT id FROM public.ferias_setores LIMIT 1),'ativo') RETURNING id INTO cid;
 INSERT INTO public.ferias_folgas_creditos(colaborador_id,tipo,origem_data,dias,justificativa,status) VALUES(cid,'ferias','2026-11-01',3,'Crédito para teste','disponivel') RETURNING id INTO credito;
 destino:=public.ferias_usar_creditos(ARRAY[credito],'criar_novo','2029-03-01',NULL,NULL,3);
 IF (SELECT status FROM public.ferias_folgas_creditos WHERE id=credito)<>'utilizado' OR (SELECT quinzena1_fim FROM public.ferias_ferias WHERE id=destino)<>'2029-03-03'::date THEN RAISE EXCEPTION 'Falha no consumo atômico'; END IF;
 bloqueou:=false;
 BEGIN PERFORM public.ferias_usar_creditos(ARRAY[credito],'criar_novo','2029-04-01',NULL,NULL,3); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%já utilizado%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou OR (SELECT count(*) FROM public.ferias_ferias WHERE colaborador_id=cid)<>1 THEN RAISE EXCEPTION 'Falha: reutilização de crédito'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='TESTES_OK_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Consumo único e repetição de crédito validados, sem dados persistidos.'; END;
END $$;
UPDATE public.dev_tracker_log SET description=description||' Aplicação de créditos de férias também tornada atômica e validada contra repetição.' WHERE occurred_on='2026-12-03' AND system_name='ferias' AND title='Retorno antecipado e férias antecipadas com confirmação';