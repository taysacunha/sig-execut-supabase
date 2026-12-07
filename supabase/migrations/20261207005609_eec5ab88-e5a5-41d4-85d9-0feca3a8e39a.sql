CREATE FUNCTION escala_trabalho_privado.substituir_horas(
 p_origem uuid,p_esperado timestamptz,p_dia date,p_natureza text,p_minutos integer,
 p_motivo text,p_justificativa text,p_motivo_edicao text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE
 original public.escala_trabalho_horas;
 novo_lote uuid;
 novo_id uuid;
 detalhe text:=btrim(coalesce(p_justificativa,''));
 correcao text:=btrim(coalesce(p_motivo_edicao,''));
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_origem IS NULL OR p_esperado IS NULL OR p_dia IS NULL OR p_minutos IS NULL OR p_minutos<=0
  OR p_natureza NOT IN ('debito','credito') OR length(detalhe)<3 OR length(correcao)<5 THEN
  RAISE EXCEPTION 'Informe data, duração positiva, tipo, motivo, detalhes e o motivo da correção.';
 END IF;
 SELECT * INTO original FROM public.escala_trabalho_horas WHERE id=p_origem;
 IF NOT FOUND THEN RAISE EXCEPTION 'O lançamento não foi encontrado. Atualize a tela.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(original.colaborador_id::text,741));
 SELECT * INTO original FROM public.escala_trabalho_horas WHERE id=p_origem FOR UPDATE;
 IF original.updated_at IS DISTINCT FROM p_esperado THEN
  RAISE EXCEPTION 'Este lançamento foi alterado por outro usuário. Atualize o extrato antes de corrigir.';
 END IF;
 IF original.status<>'ativo' THEN RAISE EXCEPTION 'Um lançamento estornado não pode ser corrigido ou reutilizado.'; END IF;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas b WHERE b.origem_id=original.id AND b.status='ativo') THEN
  RAISE EXCEPTION 'Este lançamento possui baixas ou pagamentos ativos. Desfaça essas dependências antes de corrigi-lo.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.tipo='lote' AND v.registro_id=original.lote_id AND v.status='ativo') THEN
  RAISE EXCEPTION 'Este crédito foi criado pela confirmação de presença. Desfaça a presença para corrigir os movimentos vinculados.';
 END IF;
 IF (original.dia,original.natureza,original.minutos,original.motivo,original.justificativa)
  IS NOT DISTINCT FROM (p_dia,p_natureza,p_minutos,p_motivo,detalhe) THEN
  RAISE EXCEPTION 'Nenhum dado do lançamento foi alterado.';
 END IF;
 PERFORM escala_trabalho_privado.escala_trabalho_estornar_horas(ARRAY[original.id],correcao);
 novo_lote:=escala_trabalho_privado.escala_trabalho_lancar_lote(
  gen_random_uuid(),ARRAY[original.colaborador_id],p_dia,p_natureza,p_minutos,p_motivo,detalhe
 );
 SELECT id INTO STRICT novo_id FROM public.escala_trabalho_horas WHERE lote_id=novo_lote AND colaborador_id=original.colaborador_id;
 RETURN novo_id;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.substituir_horas(uuid,timestamptz,date,text,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.substituir_horas(uuid,timestamptz,date,text,integer,text,text,text) TO authenticated;

CREATE FUNCTION escala_trabalho_privado.substituir_baixa(
 p_baixa uuid,p_esperado timestamptz,p_dia date,p_minutos integer,
 p_motivo text,p_justificativa text,p_motivo_edicao text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE
 original public.escala_trabalho_baixas;
 origem public.escala_trabalho_horas;
 novo_id uuid;
 detalhe text:=btrim(coalesce(p_justificativa,''));
 correcao text:=btrim(coalesce(p_motivo_edicao,''));
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_baixa IS NULL OR p_esperado IS NULL OR p_dia IS NULL OR p_minutos IS NULL OR p_minutos<=0
  OR length(detalhe)<3 OR length(correcao)<5 THEN
  RAISE EXCEPTION 'Informe data, duração positiva, motivo, detalhes e o motivo da correção.';
 END IF;
 SELECT * INTO original FROM public.escala_trabalho_baixas WHERE id=p_baixa;
 IF NOT FOUND THEN RAISE EXCEPTION 'A baixa não foi encontrada. Atualize a tela.'; END IF;
 SELECT * INTO STRICT origem FROM public.escala_trabalho_horas WHERE id=original.origem_id;
 PERFORM pg_advisory_xact_lock(hashtextextended(origem.colaborador_id::text,741));
 SELECT * INTO original FROM public.escala_trabalho_baixas WHERE id=p_baixa FOR UPDATE;
 SELECT * INTO origem FROM public.escala_trabalho_horas WHERE id=original.origem_id FOR UPDATE;
 IF original.updated_at IS DISTINCT FROM p_esperado THEN
  RAISE EXCEPTION 'Esta baixa foi alterada por outro usuário. Atualize o extrato antes de corrigir.';
 END IF;
 IF original.status<>'ativo' OR original.tipo<>'compensacao' THEN
  RAISE EXCEPTION 'Somente uma compensação ativa pode ser corrigida; pagamentos são alterados pela quitação.';
 END IF;
 IF origem.status<>'ativo' THEN RAISE EXCEPTION 'A origem está estornada e não pode receber outra baixa.'; END IF;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.tipo='baixa' AND v.registro_id=original.id AND v.status='ativo') THEN
  RAISE EXCEPTION 'Esta baixa foi criada pela confirmação de presença. Desfaça a presença para corrigir os movimentos vinculados.';
 END IF;
 IF (original.dia,original.minutos,original.motivo,original.justificativa)
  IS NOT DISTINCT FROM (p_dia,p_minutos,p_motivo,detalhe) THEN
  RAISE EXCEPTION 'Nenhum dado da baixa foi alterado.';
 END IF;
 PERFORM escala_trabalho_privado.escala_trabalho_estornar_baixas(ARRAY[original.id],correcao);
 novo_id:=escala_trabalho_privado.escala_trabalho_compensar(
  gen_random_uuid(),original.origem_id,p_dia,p_minutos,p_motivo,detalhe
 );
 RETURN novo_id;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.substituir_baixa(uuid,timestamptz,date,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.substituir_baixa(uuid,timestamptz,date,integer,text,text,text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_substituir_horas(
 p_origem uuid,p_esperado timestamptz,p_dia date,p_natureza text,p_minutos integer,
 p_motivo text,p_justificativa text,p_motivo_edicao text
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$
 SELECT escala_trabalho_privado.substituir_horas(p_origem,p_esperado,p_dia,p_natureza,p_minutos,p_motivo,p_justificativa,p_motivo_edicao);
$$;
CREATE FUNCTION public.escala_trabalho_substituir_baixa(
 p_baixa uuid,p_esperado timestamptz,p_dia date,p_minutos integer,
 p_motivo text,p_justificativa text,p_motivo_edicao text
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$
 SELECT escala_trabalho_privado.substituir_baixa(p_baixa,p_esperado,p_dia,p_minutos,p_motivo,p_justificativa,p_motivo_edicao);
$$;
REVOKE ALL ON FUNCTION public.escala_trabalho_substituir_horas(uuid,timestamptz,date,text,integer,text,text,text),public.escala_trabalho_substituir_baixa(uuid,timestamptz,date,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_substituir_horas(uuid,timestamptz,date,text,integer,text,text,text),public.escala_trabalho_substituir_baixa(uuid,timestamptz,date,integer,text,text,text) TO authenticated;

COMMENT ON FUNCTION public.escala_trabalho_substituir_horas(uuid,timestamptz,date,text,integer,text,text,text) IS 'Corrige um lançamento sem dependentes por estorno e substituição atômica, preservando histórico, snapshots e auditoria.';
COMMENT ON FUNCTION public.escala_trabalho_substituir_baixa(uuid,timestamptz,date,integer,text,text,text) IS 'Corrige uma compensação por estorno e nova baixa atômica; o consumo é recalculado e movimentos de presença ficam protegidos.';