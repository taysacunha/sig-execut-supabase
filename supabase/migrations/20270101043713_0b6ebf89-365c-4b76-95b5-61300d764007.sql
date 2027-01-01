CREATE OR REPLACE FUNCTION public.ferias_validar_inicio_concessivo()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.status = 'cancelada' OR coalesce(NEW.origem,'') = 'credito' THEN RETURN NEW; END IF;
  -- Não impede atualização automática de status ou edição não relacionada a um vínculo legado.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.colaborador_id IS NOT DISTINCT FROM OLD.colaborador_id
       AND NEW.quinzena1_inicio IS NOT DISTINCT FROM OLD.quinzena1_inicio
       AND NEW.periodo_aquisitivo_inicio IS NOT DISTINCT FROM OLD.periodo_aquisitivo_inicio
       AND NEW.periodo_aquisitivo_fim IS NOT DISTINCT FROM OLD.periodo_aquisitivo_fim THEN RETURN NEW; END IF;
  END IF;
  -- Nulos legados/saldos parciais continuam para revisão, sem inferir aquisição futura.
  IF NEW.periodo_aquisitivo_fim IS NOT NULL AND NEW.quinzena1_inicio < NEW.periodo_aquisitivo_fim THEN
    RAISE EXCEPTION 'O período concessivo começa em %, depois do início destas férias (%). Escolha um período aquisitivo já concluído. Para gozo antecipado, use Lançar Férias Antecipadas.', to_char(NEW.periodo_aquisitivo_fim,'DD/MM/YYYY'), to_char(NEW.quinzena1_inicio,'DD/MM/YYYY');
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.ferias_validar_inicio_concessivo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_ferias_inicio_concessivo BEFORE INSERT OR UPDATE ON public.ferias_ferias FOR EACH ROW EXECUTE FUNCTION public.ferias_validar_inicio_concessivo();