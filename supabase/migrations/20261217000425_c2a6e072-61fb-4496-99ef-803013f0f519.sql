CREATE OR REPLACE FUNCTION public.ferias_proteger_retorno()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; atual date; cid uuid;
BEGIN
 IF TG_TABLE_NAME='ferias_ferias' THEN
 cid:=NEW.colaborador_id;
 -- A troca automática de situação não edita as férias: só exige o período aquisitivo quando outro dado muda.
 IF NEW.status<>'cancelada' AND NEW.periodo_aquisitivo_inicio IS NULL AND coalesce(NEW.origem,'')<>'credito'
    AND (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
    AND EXISTS(SELECT 1 FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status='ativo') THEN RAISE EXCEPTION 'Identifique o período aquisitivo para conferir os dias antecipados.'; END IF;
 FOR r IN SELECT * FROM public.ferias_retornos_antecipados WHERE ferias_id=NEW.id AND gozo_id IS NULL AND status='ativo' LOOP
 atual:=CASE WHEN r.campo='gozo_quinzena1_fim' THEN NEW.gozo_quinzena1_fim ELSE NEW.gozo_quinzena2_fim END;
 IF NEW.status='cancelada' OR NOT NEW.gozo_diferente OR atual IS DISTINCT FROM r.fim_novo THEN
 IF EXISTS(SELECT 1 FROM public.ferias_retornos_antecipados x WHERE x.ferias_id=NEW.id AND x.campo=r.campo AND x.status='ativo' AND x.fim_novo<r.fim_novo AND x.fim_novo=atual) THEN CONTINUE; END IF;
 RAISE EXCEPTION 'Há retorno antecipado com crédito vinculado. Desfaça-o em Créditos / Débitos antes de alterar o gozo ou cancelar as férias.';
 END IF;
 END LOOP;
 ELSE
 FOR r IN SELECT * FROM public.ferias_retornos_antecipados WHERE gozo_id=NEW.id AND status='ativo' ORDER BY fim_novo ASC LIMIT 1 LOOP
 IF NEW.data_fim IS DISTINCT FROM r.fim_novo THEN RAISE EXCEPTION 'Há crédito vinculado a esse retorno. Desfaça-o antes de editar o gozo.'; END IF;
 END LOOP;
 END IF;
 RETURN NEW;
END $function$;