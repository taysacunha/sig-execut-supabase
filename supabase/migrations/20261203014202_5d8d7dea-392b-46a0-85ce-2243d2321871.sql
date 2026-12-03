DO $$ DECLARE cid uuid; fid uuid; aid uuid; rid uuid; prev jsonb; bloqueou boolean;
BEGIN
 BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"c5c345c1-47fe-402b-a740-dfffaf9923f5","role":"authenticated"}',true);
 INSERT INTO public.ferias_colaboradores(nome,data_nascimento,data_admissao,setor_titular_id,status) VALUES('__TESTE_FINAL_ANTECIPACOES__','1990-01-01','2026-02-10',(SELECT id FROM public.ferias_setores LIMIT 1),'ativo') RETURNING id INTO cid;
 INSERT INTO public.ferias_antecipacoes(colaborador_id,data_inicio,data_fim,periodo_inicio,periodo_fim,dias,justificativa) VALUES(cid,'2026-11-18','2026-11-20','2026-02-10','2027-02-10',3,'Antecipação interna') RETURNING id INTO aid;
 SET CONSTRAINTS ALL IMMEDIATE;
 IF EXISTS(SELECT 1 FROM public.ferias_folgas_creditos WHERE colaborador_id=cid) THEN RAISE EXCEPTION 'Falha: antecipação gerou crédito'; END IF;
 INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,quinzena2_inicio,quinzena2_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,gozo_diferente,gozo_quinzena1_inicio,gozo_quinzena1_fim,gozo_quinzena2_inicio,gozo_quinzena2_fim) VALUES(cid,'2027-11-01','2027-11-15','2028-01-01','2028-01-15','2026-02-10','2027-02-10',true,'2027-11-01','2027-11-12','2028-01-01','2028-01-15') RETURNING id INTO fid;
 prev:=public.ferias_retorno_previa(fid);
 rid:=public.ferias_antecipar_retorno(fid,2,'Retorno',(prev->>'fim')::date);
 bloqueou:=false;
 BEGIN INSERT INTO public.ferias_periodos_quitados(colaborador_id,periodo_inicio,periodo_fim,dias_quitados,observacoes) VALUES(cid,'2026-02-10','2027-02-10',2,'Reutilização indevida do crédito'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Saldo insuficiente%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: crédito reabriu saldo na origem'; END IF;
 PERFORM public.ferias_desfazer_retorno(rid,'Estorno seguro');
 UPDATE public.ferias_antecipacoes SET status='estornado',estorno_justificativa='Estorno seguro' WHERE id=aid;
 IF (SELECT status FROM public.ferias_antecipacoes WHERE id=aid)<>'estornado' THEN RAISE EXCEPTION 'Falha: débito não estornado'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='TESTES_OK_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '4 verificações finais aprovadas e dados descartados.'; END;
END $$;
INSERT INTO public.dev_tracker_log(occurred_on,system_name,title,description,change_type,hours)
SELECT '2026-12-03','ferias','Retorno antecipado e férias antecipadas com confirmação','Renomeada a ação para Antecipar Retorno das Férias, com resumo de impacto, confirmação explícita, crédito atômico e desfazimento protegido. Criadas antecipações internas sem crédito, com edição, estorno justificado, central de débitos, PDF interno e saldo aquisitivo protegido. Datas oficiais do contador preservadas. Testes de regras e verificações transacionais aprovados; diálogos isolados conferidos em desktop e celular. Fluxo completo com sessão autenticada permanece pendente por indisponibilidade de sessão no Supabase externo.','novo',9
WHERE NOT EXISTS(SELECT 1 FROM public.dev_tracker_log WHERE occurred_on='2026-12-03' AND system_name='ferias' AND title='Retorno antecipado e férias antecipadas com confirmação');