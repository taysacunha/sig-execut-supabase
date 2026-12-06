CREATE FUNCTION public.escala_trabalho_grupo_versao() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_grupo_versao() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER escala_versao_grupo BEFORE UPDATE ON public.escala_trabalho_grupos FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_grupo_versao();