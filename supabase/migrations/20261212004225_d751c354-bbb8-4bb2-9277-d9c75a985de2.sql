ALTER TABLE public.escala_trabalho_baixas ADD COLUMN grupo_baixa_id uuid;
CREATE INDEX escala_trabalho_baixas_grupo_baixa_idx ON public.escala_trabalho_baixas (grupo_baixa_id) WHERE grupo_baixa_id IS NOT NULL;
ALTER TABLE public.escala_trabalho_baixas DROP CONSTRAINT escala_trabalho_baixas_motivo_check;
ALTER TABLE public.escala_trabalho_baixas ADD CONSTRAINT escala_trabalho_baixas_motivo_check
 CHECK (motivo = ANY (ARRAY['trabalho_sabado','folga','saida_antecipada','desconto_folha','abatimento','outros','pagamento_he']));
ALTER TABLE public.escala_trabalho_baixas ADD CONSTRAINT escala_trabalho_baixas_abatimento_em_grupo
 CHECK (motivo <> 'abatimento' OR grupo_baixa_id IS NOT NULL);

CREATE OR REPLACE FUNCTION escala_trabalho_privado.exclusao_definitiva_ativa()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
 SELECT coalesce(current_setting('escala_trabalho.exclusao_definitiva', true),'')='on'
  AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'super_admin'::public.app_role)
$f$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.exclusao_definitiva_ativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.exclusao_definitiva_ativa() TO authenticated, service_role;

DO $patch$
DECLARE d text; n text;
BEGIN
 -- validação geral: motivos novos e exclusão definitiva
 d:=pg_get_functiondef('public.escala_trabalho_validar()'::regprocedure);
 n:=replace(d,$a$   RAISE EXCEPTION 'Este registro possui histórico. Use cancelamento ou estorno justificado.';$a$,
  $b$   IF NOT escala_trabalho_privado.exclusao_definitiva_ativa() THEN RAISE EXCEPTION 'Este registro possui histórico. Use cancelamento ou estorno justificado.'; END IF;$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de exclusão não encontrado em escala_trabalho_validar'; END IF;
 d:=n;
 n:=replace(d,$a$NEW.motivo NOT IN ('trabalho_sabado','outros')$a$,$b$NEW.motivo NOT IN ('trabalho_sabado','desconto_folha','abatimento','outros')$b$);
 IF n=d THEN RAISE EXCEPTION 'Motivos de débito não encontrados'; END IF;
 d:=n;
 n:=replace(d,$a$NEW.motivo NOT IN ('folga','saida_antecipada','outros')$a$,$b$NEW.motivo NOT IN ('folga','saida_antecipada','abatimento','outros')$b$);
 IF n=d THEN RAISE EXCEPTION 'Motivos de crédito não encontrados'; END IF;
 EXECUTE n;

 d:=pg_get_functiondef('public.escala_trabalho_presenca_registro_validar()'::regprocedure);
 n:=replace(d,$a$ IF TG_OP='DELETE' THEN RAISE EXCEPTION 'O histórico da presença não pode ser apagado.'; END IF;$a$,
  $b$ IF TG_OP='DELETE' THEN IF NOT escala_trabalho_privado.exclusao_definitiva_ativa() THEN RAISE EXCEPTION 'O histórico da presença não pode ser apagado.'; END IF; RETURN OLD; END IF;$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de exclusão não encontrado em presenca_registro_validar'; END IF;
 EXECUTE n;

 -- desfazer uma baixa em conjunto desfaz a operação inteira
 d:=pg_get_functiondef('escala_trabalho_privado.escala_trabalho_estornar_baixas(uuid[],text)'::regprocedure);
 n:=replace(d,$a$ PERFORM public.escala_trabalho_exigir_edicao();$a$,
  $b$ PERFORM public.escala_trabalho_exigir_edicao();
 p_baixas:=ARRAY(SELECT unnest(p_baixas) UNION SELECT g.id FROM public.escala_trabalho_baixas g WHERE g.status='ativo' AND g.grupo_baixa_id IN (SELECT s.grupo_baixa_id FROM public.escala_trabalho_baixas s WHERE s.id=ANY(p_baixas) AND s.grupo_baixa_id IS NOT NULL));$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho não encontrado em estornar_baixas'; END IF;
 EXECUTE n;

 d:=pg_get_functiondef('escala_trabalho_privado.substituir_baixa(uuid,timestamptz,date,integer,text,text,text)'::regprocedure);
 n:=replace(d,$a$ IF origem.status<>'ativo' THEN RAISE EXCEPTION 'A origem está estornada e não pode receber outra baixa.'; END IF;$a$,
  $b$ IF original.grupo_baixa_id IS NOT NULL THEN RAISE EXCEPTION 'Esta baixa faz parte de uma operação em conjunto. Desfaça a operação e registre novamente.'; END IF;
 IF origem.status<>'ativo' THEN RAISE EXCEPTION 'A origem está estornada e não pode receber outra baixa.'; END IF;$b$);
 IF n=d THEN RAISE EXCEPTION 'Trecho não encontrado em substituir_baixa'; END IF;
 EXECUTE n;
END $patch$;

CREATE OR REPLACE FUNCTION escala_trabalho_privado.baixar_total(p_chave uuid, p_colaborador uuid, p_modo text, p_origem uuid, p_dia date, p_minutos integer, p_motivo text, p_justificativa text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
 r record; falta integer; usar integer; qtd integer:=0; lado text; lados text[]; existente integer;
 detalhe text:=btrim(coalesce(p_justificativa,'')); mot text; nat_origem text;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL OR p_colaborador IS NULL OR p_dia IS NULL OR coalesce(p_minutos,0)<=0 OR length(detalhe)<3
  OR p_modo IS NULL OR p_modo NOT IN ('credito','debito','abatimento') THEN
  RAISE EXCEPTION 'Informe colaborador, data, duração positiva e a justificativa da baixa.';
 END IF;
 mot:=CASE WHEN p_modo='abatimento' THEN 'abatimento' ELSE p_motivo END;
 IF p_modo<>'abatimento' AND coalesce(mot,'') IN ('','abatimento','pagamento_he') THEN
  RAISE EXCEPTION 'Escolha a forma da baixa. Abatimentos e pagamentos têm fluxo próprio.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_colaborador::text,741));
 SELECT count(*) INTO existente FROM public.escala_trabalho_baixas b WHERE b.grupo_baixa_id=p_chave;
 IF existente>0 THEN
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id
   WHERE b.grupo_baixa_id=p_chave AND (h.colaborador_id<>p_colaborador OR b.dia<>p_dia OR b.motivo<>mot OR b.justificativa<>detalhe OR b.created_by IS DISTINCT FROM auth.uid())) THEN
   RAISE EXCEPTION 'Esta operação já foi registrada com outros dados.';
  END IF;
  RETURN existente;
 END IF;
 lados:=CASE WHEN p_modo='abatimento' THEN ARRAY['credito','debito'] ELSE ARRAY[p_modo] END;
 IF p_origem IS NOT NULL THEN
  SELECT h.natureza INTO nat_origem FROM public.escala_trabalho_horas h WHERE h.id=p_origem AND h.colaborador_id=p_colaborador;
  IF nat_origem IS NULL OR NOT nat_origem=ANY(lados) THEN RAISE EXCEPTION 'O lançamento informado não pertence a este colaborador ou a este tipo de baixa.'; END IF;
 END IF;
 FOREACH lado IN ARRAY lados LOOP
  falta:=p_minutos;
  FOR r IN
   SELECT h.id, (h.minutos-coalesce((SELECT sum(b.minutos) FROM public.escala_trabalho_baixas b WHERE b.origem_id=h.id AND b.status='ativo'),0))::integer AS livre
   FROM public.escala_trabalho_horas h
   WHERE h.colaborador_id=p_colaborador AND h.natureza=lado AND h.status='ativo' AND h.dia<=p_dia
    AND (p_origem IS NULL OR lado<>nat_origem OR h.id=p_origem)
   ORDER BY h.dia,h.created_at,h.id
  LOOP
   EXIT WHEN falta<=0;
   CONTINUE WHEN r.livre<=0;
   usar:=least(falta,r.livre);
   INSERT INTO public.escala_trabalho_baixas(chave_operacao,origem_id,dia,minutos,tipo,motivo,justificativa,grupo_baixa_id)
   VALUES(gen_random_uuid(),r.id,p_dia,usar,'compensacao',mot,detalhe,p_chave);
   falta:=falta-usar; qtd:=qtd+1;
  END LOOP;
  IF falta>0 THEN
   RAISE EXCEPTION 'Em % há apenas % minuto(s) de % disponíveis para esta baixa; foram solicitados %.',
    to_char(p_dia,'DD/MM/YYYY'),p_minutos-falta,CASE lado WHEN 'credito' THEN 'horas extras' ELSE 'horas devidas' END,p_minutos;
  END IF;
 END LOOP;
 RETURN qtd;
END $f$;

CREATE OR REPLACE FUNCTION escala_trabalho_privado.excluir_definitivo(p_colaborador uuid, p_justificativa text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
 ids_h uuid[]; ids_b uuid[]; ids_q uuid[]; ids_a uuid[]; ids_v uuid[]; ids_l uuid[]; ids_o uuid[]; ids_gd uuid[];
 del_l uuid[]; del_o uuid[]; del_gd uuid[]; resumo jsonb; detalhe text:=btrim(coalesce(p_justificativa,''));
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin'::public.app_role) THEN
  RAISE EXCEPTION 'A exclusão definitiva é restrita ao superadministrador.' USING ERRCODE='42501';
 END IF;
 IF p_colaborador IS NULL OR length(detalhe)<5 THEN RAISE EXCEPTION 'Informe o colaborador e a justificativa da exclusão.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_colaborador::text,741));
 SELECT coalesce(array_agg(id),'{}') INTO ids_h FROM public.escala_trabalho_horas WHERE colaborador_id=p_colaborador;
 SELECT coalesce(array_agg(id),'{}') INTO ids_b FROM public.escala_trabalho_baixas WHERE origem_id=ANY(ids_h);
 SELECT coalesce(array_agg(id),'{}') INTO ids_q FROM public.escala_trabalho_quitacoes_he WHERE colaborador_id=p_colaborador;
 SELECT coalesce(array_agg(id),'{}') INTO ids_a FROM public.escala_trabalho_alocacoes WHERE colaborador_id=p_colaborador;
 SELECT coalesce(array_agg(DISTINCT lote_id),'{}') INTO ids_l FROM public.escala_trabalho_horas WHERE id=ANY(ids_h);
 SELECT coalesce(array_agg(DISTINCT grupo_dia_id),'{}') INTO ids_gd FROM public.escala_trabalho_alocacoes WHERE id=ANY(ids_a) AND grupo_dia_id IS NOT NULL;
 SELECT coalesce(array_agg(id),'{}'),coalesce(array_agg(DISTINCT operacao_id),'{}') INTO ids_v,ids_o FROM public.escala_trabalho_presenca_vinculos
  WHERE alocacao_id=ANY(ids_a) OR (tipo='baixa' AND registro_id=ANY(ids_b));
 IF cardinality(ids_h)+cardinality(ids_q)+cardinality(ids_a)=0 THEN RAISE EXCEPTION 'Este colaborador não possui registros na Escala de Trabalho.'; END IF;

 PERFORM set_config('escala_trabalho.exclusao_definitiva','on',true);
 DELETE FROM public.escala_trabalho_presenca_vinculos WHERE id=ANY(ids_v);
 DELETE FROM public.escala_trabalho_baixas WHERE id=ANY(ids_b);
 DELETE FROM public.escala_trabalho_quitacoes_he WHERE id=ANY(ids_q);
 DELETE FROM public.escala_trabalho_horas WHERE id=ANY(ids_h);
 WITH d AS (DELETE FROM public.escala_trabalho_lotes l WHERE l.id=ANY(ids_l) AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_horas h WHERE h.lote_id=l.id) RETURNING l.id)
  SELECT coalesce(array_agg(id),'{}') INTO del_l FROM d;
 DELETE FROM public.escala_trabalho_alocacoes WHERE id=ANY(ids_a);
 WITH d AS (DELETE FROM public.escala_trabalho_presenca_operacoes o WHERE o.id=ANY(ids_o) AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.operacao_id=o.id) RETURNING o.id)
  SELECT coalesce(array_agg(id),'{}') INTO del_o FROM d;
 WITH d AS (DELETE FROM public.escala_trabalho_grupos_dia g WHERE g.id=ANY(ids_gd) AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes a WHERE a.grupo_dia_id=g.id) RETURNING g.id)
  SELECT coalesce(array_agg(id),'{}') INTO del_gd FROM d;
 PERFORM set_config('escala_trabalho.exclusao_definitiva','off',true);

 DELETE FROM public.escala_trabalho_auditoria WHERE registro_id=ANY(ids_h||ids_b||ids_q||ids_a||ids_v||del_l||del_o||del_gd);
 resumo:=jsonb_build_object('justificativa',detalhe,'lancamentos',cardinality(ids_h),'baixas',cardinality(ids_b),
  'pagamentos',cardinality(ids_q),'escalas',cardinality(ids_a),'vinculos_presenca',cardinality(ids_v));
 INSERT INTO public.escala_trabalho_auditoria(tabela,registro_id,acao,dados_anteriores,usuario_id)
 VALUES('exclusao_definitiva',p_colaborador,'DELETE',resumo,auth.uid());
 RETURN resumo;
END $f$;

CREATE OR REPLACE FUNCTION public.escala_trabalho_baixar_total(p_chave uuid, p_colaborador uuid, p_modo text, p_origem uuid, p_dia date, p_minutos integer, p_motivo text, p_justificativa text)
RETURNS integer LANGUAGE sql SET search_path TO 'public' AS
$f$SELECT * FROM escala_trabalho_privado.baixar_total(p_chave,p_colaborador,p_modo,p_origem,p_dia,p_minutos,p_motivo,p_justificativa)$f$;
CREATE OR REPLACE FUNCTION public.escala_trabalho_excluir_definitivo(p_colaborador uuid, p_justificativa text)
RETURNS jsonb LANGUAGE sql SET search_path TO 'public' AS
$f$SELECT * FROM escala_trabalho_privado.excluir_definitivo(p_colaborador,p_justificativa)$f$;

REVOKE ALL ON FUNCTION escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION escala_trabalho_privado.excluir_definitivo(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escala_trabalho_baixar_total(uuid,uuid,text,uuid,date,integer,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escala_trabalho_excluir_definitivo(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.excluir_definitivo(uuid,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_baixar_total(uuid,uuid,text,uuid,date,integer,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_excluir_definitivo(uuid,text) TO authenticated, service_role;