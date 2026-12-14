DO $patch$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('escala_trabalho_privado.escala_trabalho_estornar_horas(uuid[],text)'::regprocedure);
 n:=replace(d,$a$ UPDATE public.escala_trabalho_horas SET status='estornado'$a$,$b$
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v JOIN public.escala_trabalho_horas h ON h.lote_id=v.registro_id
  WHERE v.tipo='lote' AND v.status='ativo' AND h.id=ANY(p_origens)) THEN
  RAISE EXCEPTION 'Este lançamento foi criado pela confirmação de presença. Desfaça a presença para estornar os movimentos vinculados.';
 END IF;
 UPDATE public.escala_trabalho_horas SET status='estornado'$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de horas não encontrado'; END IF; EXECUTE n;
 d:=pg_get_functiondef('escala_trabalho_privado.escala_trabalho_estornar_baixas(uuid[],text)'::regprocedure);
 n:=replace(d,$a$ UPDATE public.escala_trabalho_baixas SET status='estornado'$a$,$b$
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.tipo='baixa' AND v.status='ativo' AND v.registro_id=ANY(p_baixas)) THEN
  RAISE EXCEPTION 'Esta baixa foi criada pela confirmação de presença. Desfaça a presença para estornar os movimentos vinculados.';
 END IF;
 UPDATE public.escala_trabalho_baixas SET status='estornado'$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de baixa não encontrado'; END IF; EXECUTE n;
 d:=pg_get_functiondef('escala_trabalho_privado.desfazer_presenca(uuid[],text)'::regprocedure);
 n:=replace(d,$a$  IF baixas IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_baixas(baixas,j); END IF;$a$,'');
 n:=replace(n,$a$  IF origens IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_horas(origens,j); END IF;$a$,'');
 n:=replace(n,$a$  UPDATE public.escala_trabalho_alocacoes SET presenca='pendente'$a$,$b$
  IF baixas IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_baixas(baixas,j); END IF;
  IF origens IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_horas(origens,j); END IF;
  UPDATE public.escala_trabalho_alocacoes SET presenca='pendente'$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de presença não encontrado'; END IF; EXECUTE n;
END $patch$;