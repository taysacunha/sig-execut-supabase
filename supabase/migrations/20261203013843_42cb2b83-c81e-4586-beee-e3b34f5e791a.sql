DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_validar_saldo_antecipado';
 d:=replace(d,'SELECT periodo_inicio,sum(dias)::int AS dias FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status=''ativo'' GROUP BY periodo_inicio', 'SELECT x.periodo_inicio,sum(x.dias)::int AS dias FROM (SELECT periodo_inicio,dias FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status=''ativo'' UNION ALL SELECT f.periodo_aquisitivo_inicio,0 FROM public.ferias_retornos_antecipados r JOIN public.ferias_ferias f ON f.id=r.ferias_id WHERE f.colaborador_id=cid AND f.periodo_aquisitivo_inicio IS NOT NULL AND r.status=''ativo'') x GROUP BY x.periodo_inicio'); EXECUTE d;
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_proteger_retorno';
 d:=replace(d,'NEW.periodo_aquisitivo_inicio IS NULL AND EXISTS','NEW.periodo_aquisitivo_inicio IS NULL AND coalesce(NEW.origem,'''')<>''credito'' AND EXISTS');
 d:=replace(d,'x.created_at>r.created_at AND x.fim_novo=atual','x.fim_novo<r.fim_novo AND x.fim_novo=atual');
 d:=replace(d,'ORDER BY created_at DESC LIMIT 1','ORDER BY fim_novo ASC LIMIT 1'); EXECUTE d;
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_retorno_previa';
 d:=replace(d,'IF g.id IS NOT NULL THEN ini:=g.data_inicio;', 'IF g.id IS NULL AND f.vender_dias AND NOT f.gozo_diferente AND NOT f.periodo_unico THEN RAISE EXCEPTION ''Há dias vendidos. Defina o gozo real na seção de Exceções antes de antecipar o retorno; dias vendidos não podem gerar crédito.''; END IF; IF g.id IS NOT NULL THEN ini:=g.data_inicio;'); EXECUTE d;
END $$;