CREATE OR REPLACE FUNCTION public.dev_tracker_log_normalizar_sistema()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.system_name := lower(btrim(NEW.system_name));
  IF NEW.system_name IS NULL OR NEW.system_name NOT IN ('infraestrutura', 'escalas', 'vendas', 'ferias', 'estoque', 'despesas') THEN
    RAISE EXCEPTION 'Sistema inválido no registro de desenvolvimento. Informe infraestrutura, escalas, vendas, ferias, estoque ou despesas.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER dev_tracker_log_normalizar_sistema
BEFORE INSERT OR UPDATE ON public.dev_tracker_log
FOR EACH ROW EXECUTE FUNCTION public.dev_tracker_log_normalizar_sistema();

UPDATE public.dev_tracker_log
SET system_name = lower(btrim(system_name))
WHERE system_name IS DISTINCT FROM lower(btrim(system_name))
  AND lower(btrim(system_name)) IN ('infraestrutura', 'escalas', 'vendas', 'ferias', 'estoque', 'despesas');

DO $$
DECLARE v_hours numeric; v_count bigint; v_after numeric; v_key text; v_name text;
BEGIN
  SELECT sum(hours), count(*) INTO v_hours, v_count FROM public.dev_tracker_log;
  SELECT legacy_key INTO v_key FROM public.dev_tracker_log WHERE id = 'cd6afbde-e202-4ce0-a3f5-f895cffdf513';
  UPDATE public.dev_tracker_log SET system_name = ' DESPESAS ' WHERE id = 'cd6afbde-e202-4ce0-a3f5-f895cffdf513' RETURNING system_name INTO v_name;
  IF v_name IS DISTINCT FROM 'despesas' THEN RAISE EXCEPTION 'Falha na normalização de sistema'; END IF;
  BEGIN
    UPDATE public.dev_tracker_log SET system_name = 'sistema_inexistente' WHERE id = 'cd6afbde-e202-4ce0-a3f5-f895cffdf513';
    RAISE EXCEPTION 'Sistema inválido foi aceito';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT sum(hours) INTO v_after FROM public.dev_tracker_log;
  IF v_after IS DISTINCT FROM v_hours OR (SELECT count(*) FROM public.dev_tracker_log) <> v_count THEN RAISE EXCEPTION 'Horas ou quantidade de registros alteradas'; END IF;
  IF (SELECT legacy_key FROM public.dev_tracker_log WHERE id = 'cd6afbde-e202-4ce0-a3f5-f895cffdf513') IS DISTINCT FROM v_key THEN RAISE EXCEPTION 'Proteção do acervo alterada'; END IF;
  IF EXISTS (SELECT 1 FROM public.dev_tracker_log WHERE system_name NOT IN ('infraestrutura', 'escalas', 'vendas', 'ferias', 'estoque', 'despesas') OR system_name IS NULL) THEN RAISE EXCEPTION 'Restam identificadores inválidos'; END IF;
END;
$$;