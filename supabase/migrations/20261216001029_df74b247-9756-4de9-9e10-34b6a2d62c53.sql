CREATE OR REPLACE FUNCTION escala_trabalho_privado.edicao_horas_ativa()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(current_setting('escala_trabalho.edicao_horas', true),'')='on'
  AND auth.uid() IS NOT NULL AND public.can_edit_system(auth.uid(),'ferias')
$$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.edicao_horas_ativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.edicao_horas_ativa() TO authenticated, service_role;

DO $patch$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.escala_trabalho_validar()'::regprocedure);
 n:=replace(d,
  $a$IF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) THEN RAISE EXCEPTION 'Para corrigir horas, estorne o lançamento e cadastre a correção.'; END IF;$a$,
  $b$IF escala_trabalho_privado.edicao_horas_ativa() THEN
     IF (to_jsonb(NEW)-ARRAY['dia','natureza','minutos','motivo','justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['dia','natureza','minutos','motivo','justificativa','updated_at']) THEN RAISE EXCEPTION 'A edição altera somente data, tipo, horas, motivo e justificativa do lançamento.'; END IF;
     IF NEW.natureza IS DISTINCT FROM OLD.natureza AND EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE origem_id=NEW.id AND status='ativo') THEN RAISE EXCEPTION 'O tipo não pode ser alterado: este lançamento já possui baixa ou pagamento.'; END IF;
     IF NEW.minutos<(SELECT coalesce(sum(minutos),0) FROM public.escala_trabalho_baixas WHERE origem_id=NEW.id AND status='ativo') THEN RAISE EXCEPTION 'As horas não podem ficar menores do que o total já baixado deste lançamento.'; END IF;
     IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE origem_id=NEW.id AND status='ativo' AND dia<NEW.dia) THEN RAISE EXCEPTION 'A data não pode ser posterior a uma baixa já registrada deste lançamento.'; END IF;
    ELSIF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) THEN RAISE EXCEPTION 'Use a edição do lançamento para corrigir data, horários, tipo, motivo ou justificativa.'; END IF;$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de alteração de horas não encontrado em escala_trabalho_validar'; END IF;
 EXECUTE n;
END $patch$;

CREATE FUNCTION escala_trabalho_privado.editar_horas(
 p_origem uuid,p_esperado timestamptz,p_dia date,p_natureza text,p_minutos integer,p_motivo text,p_justificativa text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE
 original public.escala_trabalho_horas;
 detalhe text:=btrim(coalesce(p_justificativa,''));
 consumido bigint; primeira date;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_origem IS NULL OR p_esperado IS NULL OR p_dia IS NULL OR p_minutos IS NULL OR p_minutos<=0
  OR p_natureza IS NULL OR p_natureza NOT IN ('debito','credito') OR p_motivo IS NULL OR length(detalhe)<3 THEN
  RAISE EXCEPTION 'Informe data, horários válidos, tipo, motivo e justificativa.';
 END IF;
 IF (p_natureza='debito' AND p_motivo NOT IN ('atestado_medico','consulta_medica','falta','outros'))
  OR (p_natureza='credito' AND p_motivo NOT IN ('trabalho_sabado','hora_extra','outros')) THEN
  RAISE EXCEPTION 'O motivo não corresponde ao tipo do lançamento.';
 END IF;
 SELECT * INTO original FROM public.escala_trabalho_horas WHERE id=p_origem;
 IF NOT FOUND THEN RAISE EXCEPTION 'O lançamento não foi encontrado. Atualize a tela.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(original.colaborador_id::text,741));
 SELECT * INTO original FROM public.escala_trabalho_horas WHERE id=p_origem FOR UPDATE;
 IF original.updated_at IS DISTINCT FROM p_esperado THEN
  RAISE EXCEPTION 'Este lançamento foi alterado por outro usuário. Atualize a tela antes de editar.';
 END IF;
 IF original.status<>'ativo' THEN RAISE EXCEPTION 'Um lançamento estornado não pode ser editado.'; END IF;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.tipo='lote' AND v.registro_id=original.lote_id AND v.status='ativo') THEN
  RAISE EXCEPTION 'Este lançamento foi criado pela confirmação de presença. Desfaça a presença para corrigir os horários.';
 END IF;
 IF (original.dia,original.natureza,original.minutos,original.motivo,original.justificativa)
  IS NOT DISTINCT FROM (p_dia,p_natureza,p_minutos,p_motivo,detalhe) THEN
  RAISE EXCEPTION 'Nenhum dado do lançamento foi alterado.';
 END IF;
 SELECT coalesce(sum(minutos),0),min(dia) INTO consumido,primeira FROM public.escala_trabalho_baixas WHERE origem_id=original.id AND status='ativo';
 IF consumido>0 THEN
  IF p_natureza<>original.natureza THEN RAISE EXCEPTION 'O tipo não pode ser alterado: este lançamento já possui baixa ou pagamento. Desfaça a baixa antes.'; END IF;
  IF p_minutos<consumido THEN RAISE EXCEPTION 'Este lançamento já teve % minuto(s) baixados; as horas não podem ficar menores do que isso. Desfaça a baixa antes.',consumido; END IF;
  IF p_dia>primeira THEN RAISE EXCEPTION 'A data não pode ser posterior à primeira baixa deste lançamento (%). Desfaça a baixa antes.',to_char(primeira,'DD/MM/YYYY'); END IF;
 END IF;
 PERFORM set_config('escala_trabalho.edicao_horas','on',true);
 UPDATE public.escala_trabalho_horas SET dia=p_dia,natureza=p_natureza,minutos=p_minutos,motivo=p_motivo,justificativa=detalhe WHERE id=original.id;
 PERFORM set_config('escala_trabalho.edicao_horas','off',true);
 RETURN original.id;
EXCEPTION WHEN OTHERS THEN
 PERFORM set_config('escala_trabalho.edicao_horas','off',true);
 RAISE;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.editar_horas(uuid,timestamptz,date,text,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.editar_horas(uuid,timestamptz,date,text,integer,text,text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_editar_horas(
 p_origem uuid,p_esperado timestamptz,p_dia date,p_natureza text,p_minutos integer,p_motivo text,p_justificativa text
) RETURNS uuid LANGUAGE sql SET search_path=public AS $$
 SELECT escala_trabalho_privado.editar_horas(p_origem,p_esperado,p_dia,p_natureza,p_minutos,p_motivo,p_justificativa);
$$;
REVOKE ALL ON FUNCTION public.escala_trabalho_editar_horas(uuid,timestamptz,date,text,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_editar_horas(uuid,timestamptz,date,text,integer,text,text) TO authenticated;
COMMENT ON FUNCTION public.escala_trabalho_editar_horas(uuid,timestamptz,date,text,integer,text,text) IS 'Edita no próprio registro um lançamento ativo (data, tipo, minutos, motivo, justificativa), respeitando baixas existentes; a auditoria guarda o antes e o depois.';