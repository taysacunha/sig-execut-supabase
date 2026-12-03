ALTER TABLE public.ferias_folgas_creditos DROP CONSTRAINT ferias_folgas_creditos_status_check;
ALTER TABLE public.ferias_folgas_creditos ADD CONSTRAINT ferias_folgas_creditos_status_check CHECK(status IN ('disponivel','utilizado','pago','estornado'));
ALTER FUNCTION public.ferias_retorno_previa(uuid) SECURITY INVOKER;
ALTER POLICY antecipacoes_view ON public.ferias_antecipacoes USING(public.can_view_system((select auth.uid()),'ferias'));
ALTER POLICY antecipacoes_insert ON public.ferias_antecipacoes WITH CHECK(public.can_edit_system((select auth.uid()),'ferias'));
ALTER POLICY antecipacoes_update ON public.ferias_antecipacoes USING(public.can_edit_system((select auth.uid()),'ferias')) WITH CHECK(public.can_edit_system((select auth.uid()),'ferias'));
ALTER POLICY retornos_view ON public.ferias_retornos_antecipados USING(public.can_view_system((select auth.uid()),'ferias'));
DO $$ DECLARE n text; d text; BEGIN
 FOREACH n IN ARRAY ARRAY['ferias_validar_saldo_antecipado','ferias_antecipacoes_conflitos','ferias_retorno_previa'] LOOP
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=n;
 d:=replace(d, 'tipo<>''venda''', 'tipo=''gozo_diferente'''); EXECUTE d;
 END LOOP;
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='ferias_validar_periodo_unico';
 d:=replace(d,'NEW.gozo_diferente := false;','-- Keep an explicitly recorded internal early return.'); EXECUTE d;
END $$;
CREATE OR REPLACE FUNCTION public.ferias_antecipacoes_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.module_audit_logs(module_name,table_name,record_id,action,old_data,new_data,changed_by,changed_by_email) VALUES('ferias',TG_TABLE_NAME,NEW.id,TG_OP,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END,to_jsonb(NEW),auth.uid(),coalesce(auth.jwt()->>'email','sistema@interno'));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ferias_antecipacoes_audit() FROM PUBLIC,anon,authenticated;
DROP TRIGGER antecipacoes_audit ON public.ferias_antecipacoes;
DROP TRIGGER retornos_audit ON public.ferias_retornos_antecipados;
CREATE TRIGGER antecipacoes_audit AFTER INSERT OR UPDATE ON public.ferias_antecipacoes FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_audit();
CREATE TRIGGER retornos_audit AFTER INSERT OR UPDATE ON public.ferias_retornos_antecipados FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_audit();
COMMENT ON FUNCTION public.ferias_antecipar_retorno(uuid,integer,text,date) IS 'Intentionally callable by authenticated: checks can_edit_system before any access; row lock, expected-date validation and atomic credit/gozo mutation. No anon execution.';
COMMENT ON FUNCTION public.ferias_desfazer_retorno(uuid,text) IS 'Intentionally callable by authenticated: checks can_edit_system before any access; requires unused credit and unchanged dependent gozo. No anon execution.';