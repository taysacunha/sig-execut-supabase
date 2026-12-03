DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_usar_creditos';
 d:=replace(d,'p_inicio date, p_destino uuid, p_quinzena integer, p_dias_esperados integer)', 'p_inicio date DEFAULT NULL, p_destino uuid DEFAULT NULL, p_quinzena integer DEFAULT NULL, p_dias_esperados integer DEFAULT NULL)'); EXECUTE d;
END $$;