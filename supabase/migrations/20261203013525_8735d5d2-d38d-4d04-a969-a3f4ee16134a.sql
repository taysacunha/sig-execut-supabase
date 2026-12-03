DO $$ DECLARE d text; ins text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_antecipar_retorno';
 ins:='INSERT INTO public.ferias_retornos_antecipados(ferias_id,credito_id,gozo_id,campo,fim_anterior,fim_novo,dias,justificativa,created_by) VALUES(f.id,credito,gid,prev->>''campo'',fim,novo,p_dias,btrim(p_justificativa),auth.uid()) RETURNING id INTO retorno;';
 d:=replace(d,ins,''); d:=replace(d,'IF gid IS NOT NULL THEN UPDATE public.ferias_gozo_periodos',ins || ' IF gid IS NOT NULL THEN UPDATE public.ferias_gozo_periodos'); EXECUTE d;
END $$;