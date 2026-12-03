DO $$
DECLARE cid uuid; aid uuid; fid uuid; rid uuid; credito uuid; prev jsonb; bloqueou boolean; total integer; hoje date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"c5c345c1-47fe-402b-a740-dfffaf9923f5","role":"authenticated"}',true);
 INSERT INTO public.ferias_colaboradores(nome,data_nascimento,data_admissao,setor_titular_id,status) VALUES('__TESTE_ANTECIPACOES_ROLLBACK__','1990-01-01','2026-02-10',(SELECT id FROM public.ferias_setores LIMIT 1),'ativo') RETURNING id INTO cid;
 INSERT INTO public.ferias_antecipacoes(colaborador_id,data_inicio,data_fim,periodo_inicio,periodo_fim,dias,justificativa) VALUES(cid,'2026-11-18','2026-11-20','2026-02-10','2027-02-10',999,'Teste de 3 dias') RETURNING id INTO aid;
 SELECT dias INTO total FROM public.ferias_antecipacoes WHERE id=aid;
 IF total<>3 THEN RAISE EXCEPTION 'Falha: dias inclusivos'; END IF;
 SET CONSTRAINTS ALL IMMEDIATE;
 bloqueou:=false;
 BEGIN
 INSERT INTO public.ferias_antecipacoes(colaborador_id,data_inicio,data_fim,periodo_inicio,periodo_fim,dias,justificativa) VALUES(cid,'2026-11-19','2026-11-19','2026-02-10','2027-02-10',1,'Duplicidade');
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%conflita%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: duplicidade permitida'; END IF;
 bloqueou:=false;
 BEGIN
 INSERT INTO public.ferias_afastamentos(colaborador_id,motivo,data_inicio,data_fim) VALUES(cid,'atestado_medico','2026-11-19','2026-11-19');
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%conflita%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: afastamento conflitante permitido'; END IF;
 bloqueou:=false;
 BEGIN
 INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,quinzena2_inicio,quinzena2_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim) VALUES(cid,'2027-11-01','2027-11-15','2028-01-01','2028-01-15','2026-02-10','2027-02-10');
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Saldo insuficiente%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: 3 dias antecipados reutilizados'; END IF;
 INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,quinzena2_inicio,quinzena2_fim,periodo_aquisitivo_inicio,periodo_aquisitivo_fim,gozo_diferente,gozo_quinzena1_inicio,gozo_quinzena1_fim,gozo_quinzena2_inicio,gozo_quinzena2_fim) VALUES(cid,'2027-11-01','2027-11-15','2028-01-01','2028-01-15','2026-02-10','2027-02-10',true,'2027-11-01','2027-11-12','2028-01-01','2028-01-15') RETURNING id INTO fid;
 prev:=public.ferias_retorno_previa(fid);
 rid:=public.ferias_antecipar_retorno(fid,2,'Teste de retorno',(prev->>'fim')::date);
 SELECT credito_id INTO credito FROM public.ferias_retornos_antecipados WHERE id=rid;
 SELECT dias INTO total FROM public.ferias_folgas_creditos WHERE id=credito;
 IF total<>2 THEN RAISE EXCEPTION 'Falha: crédito de retorno'; END IF;
 IF (SELECT quinzena2_fim FROM public.ferias_ferias WHERE id=fid)<>'2028-01-15'::date THEN RAISE EXCEPTION 'Falha: datas oficiais alteradas'; END IF;
 bloqueou:=false;
 BEGIN PERFORM public.ferias_antecipar_retorno(fid,2,'Repetição','2028-01-15'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%outro usuário%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: repetição concorrente'; END IF;
 UPDATE public.ferias_folgas_creditos SET status='pago' WHERE id=credito;
 bloqueou:=false;
 BEGIN PERFORM public.ferias_desfazer_retorno(rid,'Teste'); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%já foi utilizado%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: estorno de crédito pago'; END IF;
 UPDATE public.ferias_folgas_creditos SET status='disponivel' WHERE id=credito;
 PERFORM public.ferias_desfazer_retorno(rid,'Teste de desfazimento');
 IF (SELECT gozo_quinzena2_fim FROM public.ferias_ferias WHERE id=fid)<>'2028-01-15'::date OR (SELECT status FROM public.ferias_folgas_creditos WHERE id=credito)<>'estornado' THEN RAISE EXCEPTION 'Falha: restauração do retorno'; END IF;
 UPDATE public.ferias_antecipacoes SET status='estornado',estorno_justificativa='Teste' WHERE id=aid;
 bloqueou:=false;
 BEGIN UPDATE public.ferias_antecipacoes SET status='ativo' WHERE id=aid; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%não pode ser reutilizada%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: reutilização de estorno'; END IF;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 bloqueou:=false;
 BEGIN PERFORM public.ferias_retorno_previa(fid); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Sem permissão%' THEN RAISE; END IF; bloqueou:=true; END;
 IF NOT bloqueou THEN RAISE EXCEPTION 'Falha: acesso sem permissão'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='TESTES_OK_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '12 verificações aprovadas; dados de teste descartados.';
 END;
END $$;