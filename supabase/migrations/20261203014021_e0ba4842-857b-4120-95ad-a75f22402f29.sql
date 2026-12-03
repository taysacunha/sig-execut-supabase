DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_validar_saldo_antecipado';
 d:=replace(d,'END-coalesce(f.dias_vendidos,0);','END-CASE WHEN f.periodo_unico THEN 0 ELSE coalesce(f.dias_vendidos,0) END;');
 d:=replace(d,'SELECT f.periodo_aquisitivo_inicio,0 FROM public.ferias_retornos_antecipados r JOIN public.ferias_ferias f ON f.id=r.ferias_id WHERE f.colaborador_id=cid AND f.periodo_aquisitivo_inicio IS NOT NULL', 'SELECT fr2.periodo_aquisitivo_inicio,0 FROM public.ferias_retornos_antecipados r JOIN public.ferias_ferias fr2 ON fr2.id=r.ferias_id WHERE fr2.colaborador_id=cid AND fr2.periodo_aquisitivo_inicio IS NOT NULL'); EXECUTE d;
END $$;
DO $$ DECLARE cid uuid; fid uuid; rid uuid; rid2 uuid; prev jsonb; bloqueou boolean;
BEGIN
 BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"c5c345c1-47fe-402b-a740-dfffaf9923f5","role":"authenticated"}',true);
 INSERT INTO public.ferias_colaboradores(nome,data_nascimento,data_admissao,setor_titular_id,status) VALUES('__TESTE_RETORNO_ROLLBACK__','1990-01-01','2026-02-10',(SELECT id FROM public.ferias_setores LIMIT 1),'ativo') RETURNING id INTO cid;
 INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,periodo_unico,is_excecao,excecao_justificativa) VALUES(cid,'2027-11-01','2027-11-30','2026-02-10','2027-02-10',true,true,'Teste de período único') RETURNING id INTO fid;
 prev:=public.ferias_retorno_previa(fid);
 rid:=public.ferias_antecipar_retorno(fid,3,'Teste',(prev->>'fim')::date);
 SET CONSTRAINTS ALL IMMEDIATE;
 IF (SELECT gozo_quinzena1_fim FROM public.ferias_ferias WHERE id=fid)<>'2027-11-27'::date OR (SELECT quinzena1_fim FROM public.ferias_ferias WHERE id=fid)<>'2027-11-30'::date OR (SELECT gozo_diferente FROM public.ferias_ferias WHERE id=fid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Falha no retorno de período único'; END IF;
 prev:=public.ferias_retorno_previa(fid);
 rid2:=public.ferias_antecipar_retorno(fid,2,'Segundo retorno',(prev->>'fim')::date);
 bloqueou:=false;
 BEGIN PERFORM public.ferias_desfazer_retorno(rid,'Desfazer origem'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%alterações posteriores%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: origem desfeita antes do dependente'; END IF;
 PERFORM public.ferias_desfazer_retorno(rid2,'Desfazer segundo retorno');
 PERFORM public.ferias_desfazer_retorno(rid,'Desfazer primeiro retorno');
 IF (SELECT gozo_quinzena1_fim FROM public.ferias_ferias WHERE id=fid)<>'2027-11-30'::date THEN RAISE EXCEPTION 'Falha: restauração sequencial'; END IF;
 IF has_function_privilege('anon','public.ferias_antecipar_retorno(uuid,integer,text,date)','EXECUTE') OR has_function_privilege('anon','public.ferias_desfazer_retorno(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Falha: acesso anônimo'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='TESTES_OK_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '5 verificações adicionais aprovadas, sem dados persistidos.'; END;
END $$;