DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_validar_saldo_antecipado';
 d:=replace(d,'usado:=p.dias;', 'SELECT p.dias + coalesce(sum(r.dias),0)::int INTO usado FROM public.ferias_retornos_antecipados r JOIN public.ferias_ferias fr ON fr.id=r.ferias_id WHERE fr.colaborador_id=cid AND fr.periodo_aquisitivo_inicio=p.periodo_inicio AND r.status=''ativo'';');
 EXECUTE d;
END $$;
CREATE OR REPLACE FUNCTION public.ferias_proteger_retorno() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; atual date; cid uuid;
BEGIN
 IF TG_TABLE_NAME='ferias_ferias' THEN
 cid:=NEW.colaborador_id;
 IF NEW.status<>'cancelada' AND NEW.periodo_aquisitivo_inicio IS NULL AND EXISTS(SELECT 1 FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status='ativo') THEN RAISE EXCEPTION 'Identifique o período aquisitivo para conferir os dias antecipados.'; END IF;
 FOR r IN SELECT * FROM public.ferias_retornos_antecipados WHERE ferias_id=NEW.id AND gozo_id IS NULL AND status='ativo' LOOP
 atual:=CASE WHEN r.campo='gozo_quinzena1_fim' THEN NEW.gozo_quinzena1_fim ELSE NEW.gozo_quinzena2_fim END;
 IF NEW.status='cancelada' OR NOT NEW.gozo_diferente OR atual IS DISTINCT FROM r.fim_novo THEN
 IF EXISTS(SELECT 1 FROM public.ferias_retornos_antecipados x WHERE x.ferias_id=NEW.id AND x.campo=r.campo AND x.status='ativo' AND x.created_at>r.created_at AND x.fim_novo=atual) THEN CONTINUE; END IF;
 RAISE EXCEPTION 'Há retorno antecipado com crédito vinculado. Desfaça-o em Créditos / Débitos antes de alterar o gozo ou cancelar as férias.';
 END IF;
 END LOOP;
 ELSE
 FOR r IN SELECT * FROM public.ferias_retornos_antecipados WHERE gozo_id=NEW.id AND status='ativo' ORDER BY created_at DESC LIMIT 1 LOOP
 IF NEW.data_fim IS DISTINCT FROM r.fim_novo THEN RAISE EXCEPTION 'Há crédito vinculado a esse retorno. Desfaça-o antes de editar o gozo.'; END IF;
 END LOOP;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ferias_proteger_retorno() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER z_proteger_retorno BEFORE UPDATE ON public.ferias_ferias FOR EACH ROW EXECUTE FUNCTION public.ferias_proteger_retorno();
CREATE TRIGGER z_proteger_retorno BEFORE UPDATE ON public.ferias_gozo_periodos FOR EACH ROW EXECUTE FUNCTION public.ferias_proteger_retorno();
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_desfazer_retorno';
 d:=replace(d,'IF r.gozo_id IS NOT NULL THEN UPDATE public.ferias_gozo_periodos', 'UPDATE public.ferias_retornos_antecipados SET status=''estornado'',updated_at=now() WHERE id=r.id; IF r.gozo_id IS NOT NULL THEN UPDATE public.ferias_gozo_periodos'); EXECUTE d;
END $$;