CREATE SCHEMA IF NOT EXISTS escala_trabalho_privado;
REVOKE ALL ON SCHEMA escala_trabalho_privado FROM PUBLIC,anon;
GRANT USAGE ON SCHEMA escala_trabalho_privado TO authenticated,service_role;
DO $$ DECLARE f record; args text; chamada text; BEGIN
 FOR f IN SELECT p.oid,p.proname,pg_get_function_identity_arguments(p.oid) assinatura,pg_get_function_arguments(p.oid) argumentos,pg_get_function_result(p.oid) resultado,p.proargnames,p.pronargs FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('escala_trabalho_saldo','escala_trabalho_lancar_lote','escala_trabalho_estornar_horas','escala_trabalho_compensar','escala_trabalho_estornar_baixas','escala_trabalho_preparar_he','escala_trabalho_atualizar_pagamento') LOOP
  SELECT string_agg(quote_ident(f.proargnames[i]),', ' ORDER BY i) INTO args FROM generate_series(1,f.pronargs) i;
  EXECUTE format('ALTER FUNCTION public.%I(%s) SET SCHEMA escala_trabalho_privado',f.proname,f.assinatura);
  chamada:=format('SELECT * FROM escala_trabalho_privado.%I(%s)',f.proname,args);
  EXECUTE format('CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE sql SECURITY INVOKER SET search_path=public AS %L',f.proname,f.argumentos,f.resultado,chamada);
  EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC,anon',f.proname,f.assinatura);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated',f.proname,f.assinatura);
 END LOOP;
END $$;

ALTER TABLE public.escala_trabalho_lotes ADD CONSTRAINT escala_lote_estorno_preenchido CHECK(status<>'estornado' OR coalesce(length(btrim(estorno_justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_horas ADD CONSTRAINT escala_horas_estorno_preenchido CHECK(status<>'estornado' OR coalesce(length(btrim(estorno_justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_baixas ADD CONSTRAINT escala_baixas_estorno_preenchido CHECK(status<>'estornado' OR coalesce(length(btrim(estorno_justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_baixas ADD CONSTRAINT escala_valor_hora_obrigatorio CHECK(tipo<>'pagamento_he' OR (valor_hora IS NOT NULL AND valor_hora>0));
ALTER TABLE public.escala_trabalho_quitacoes_he ADD CONSTRAINT escala_he_estorno_preenchido CHECK(status<>'estornado' OR coalesce(length(btrim(estorno_justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_alocacoes ADD CONSTRAINT escala_cancelamento_preenchido CHECK(status<>'cancelado' OR coalesce(length(btrim(justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_grupos_dia ADD CONSTRAINT escala_grupo_cancelamento_preenchido CHECK(status<>'cancelado' OR coalesce(length(btrim(justificativa)),0)>0);
ALTER TABLE public.escala_trabalho_alocacoes ADD COLUMN chave_operacao uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
CREATE INDEX escala_grupos_dia_grupo ON public.escala_trabalho_grupos_dia(grupo_id);
CREATE INDEX escala_grupos_dia_sabado ON public.escala_trabalho_grupos_dia(sabado_id,dia);
CREATE INDEX escala_alocacoes_grupo_dia_fk ON public.escala_trabalho_alocacoes(grupo_dia_id,sabado_id,dia);
CREATE INDEX escala_alocacoes_sabado_dia_fk ON public.escala_trabalho_alocacoes(sabado_id,dia);

DO $$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef('public.escala_trabalho_validar()'::regprocedure) INTO def;
 def:=replace(def,'ARRAY[''status'',''estorno_justificativa'',''updated_at'']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY[''status'',''estorno_justificativa'',''updated_at'']) OR OLD.status=''estornado'' THEN RAISE EXCEPTION ''Para corrigir uma baixa',
 'ARRAY[''status'',''estorno_justificativa'',''updated_at'',''valor_total'']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY[''status'',''estorno_justificativa'',''updated_at'',''valor_total'']) OR OLD.status=''estornado'' THEN RAISE EXCEPTION ''Para corrigir uma baixa');
 def:=replace(def,'IF NEW.tipo=''pagamento_he'' THEN','IF NEW.tipo=''compensacao'' AND ((o.natureza=''debito'' AND NEW.motivo NOT IN (''trabalho_sabado'',''outros'')) OR (o.natureza=''credito'' AND NEW.motivo NOT IN (''folga'',''saida_antecipada'',''outros''))) THEN RAISE EXCEPTION ''O motivo de baixa não corresponde a estas horas devidas ou disponíveis.''; END IF; IF NEW.tipo=''pagamento_he'' THEN');
 EXECUTE def;
END $$;

CREATE FUNCTION escala_trabalho_privado.impedimento(p_colaborador uuid,p_dia date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE
 WHEN EXISTS(SELECT 1 FROM public.ferias_afastamentos WHERE colaborador_id=p_colaborador AND p_dia BETWEEN data_inicio AND data_fim) THEN 'afastamento'
 WHEN EXISTS(SELECT 1 FROM public.ferias_antecipacoes WHERE colaborador_id=p_colaborador AND status='ativo' AND p_dia BETWEEN data_inicio AND data_fim) THEN 'férias antecipadas'
 WHEN EXISTS(
 SELECT 1 FROM public.ferias_ferias f WHERE f.colaborador_id=p_colaborador AND f.status NOT IN ('cancelada','rejeitada') AND (
 EXISTS(SELECT 1 FROM public.ferias_gozo_periodos g WHERE g.ferias_id=f.id AND g.tipo='gozo_diferente' AND p_dia BETWEEN g.data_inicio AND g.data_fim)
 OR (NOT EXISTS(SELECT 1 FROM public.ferias_gozo_periodos g WHERE g.ferias_id=f.id AND g.tipo='gozo_diferente') AND
 (p_dia BETWEEN CASE WHEN f.gozo_diferente THEN coalesce(f.gozo_quinzena1_inicio,f.quinzena1_inicio) ELSE f.quinzena1_inicio END AND CASE WHEN f.gozo_diferente THEN coalesce(f.gozo_quinzena1_fim,f.quinzena1_fim) ELSE f.quinzena1_fim END
 OR (NOT coalesce(f.q2_cancelado,false) AND NOT coalesce(f.periodo_unico,false) AND p_dia BETWEEN CASE WHEN f.gozo_diferente THEN coalesce(f.gozo_quinzena2_inicio,f.quinzena2_inicio) ELSE f.quinzena2_inicio END AND CASE WHEN f.gozo_diferente THEN coalesce(f.gozo_quinzena2_fim,f.quinzena2_fim) ELSE f.quinzena2_fim END)))
 )) THEN 'férias' END;
$$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.impedimento(uuid,date) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.escala_trabalho_alocacao_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.ferias_colaboradores; s public.escala_trabalho_sabados; g public.escala_trabalho_grupos_dia; saldo record; impedimento text; unidade_anterior text;
BEGIN
 IF TG_TABLE_NAME='escala_trabalho_grupos_dia' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.grupo_id::text||NEW.dia::text,742));
  IF TG_OP='INSERT' THEN
   SELECT nome INTO NEW.nome_snapshot FROM public.escala_trabalho_grupos WHERE id=NEW.grupo_id AND ativo;
   IF NEW.nome_snapshot IS NULL THEN RAISE EXCEPTION 'Este grupo está inativo ou não foi encontrado.'; END IF;
  ELSE
   IF (to_jsonb(NEW)-ARRAY['status','justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','justificativa','updated_at']) OR OLD.status='cancelado' THEN RAISE EXCEPTION 'Use uma transferência explícita; não é possível alterar a origem deste grupo.'; END IF;
   IF NEW.status='cancelado' AND EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=NEW.id AND status='ativo') THEN RAISE EXCEPTION 'Cancele ou transfira primeiro os integrantes deste grupo.'; END IF;
  END IF;
  IF NEW.status='ativo' AND EXISTS(SELECT 1 FROM public.escala_trabalho_grupos_dia WHERE grupo_id=NEW.grupo_id AND dia=NEW.dia AND status='ativo' AND id<>NEW.id) THEN RAISE EXCEPTION 'Este grupo já está alocado neste sábado. Para mudar de unidade, use Transferir.'; END IF;
  RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.colaborador_id::text,741));
 SELECT * INTO STRICT s FROM public.escala_trabalho_sabados WHERE id=NEW.sabado_id;
 IF NEW.dia IS DISTINCT FROM s.dia THEN RAISE EXCEPTION 'A data da alocação precisa corresponder ao sábado selecionado.'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-ARRAY['status','justificativa','updated_at','sabado_id','grupo_dia_id','saldo_snapshot_minutos']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','justificativa','updated_at','sabado_id','grupo_dia_id','saldo_snapshot_minutos']) OR OLD.status='cancelado' THEN RAISE EXCEPTION 'Os dados e saldos históricos desta alocação não podem ser alterados.'; END IF;
  IF OLD.presenca<>'pendente' AND (NEW.status<>OLD.status OR NEW.sabado_id<>OLD.sabado_id) THEN RAISE EXCEPTION 'Desfaça a confirmação e seus lançamentos antes de transferir ou cancelar.'; END IF;
 ELSE
  SELECT * INTO STRICT c FROM public.ferias_colaboradores WHERE id=NEW.colaborador_id;
  IF c.status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Este colaborador está inativo e não pode ser alocado.'; END IF;
  NEW.nome_snapshot:=c.nome;
  SELECT nome INTO NEW.unidade_cadastro_snapshot FROM public.ferias_unidades WHERE id=c.unidade_id;
  SELECT nome INTO NEW.setor_snapshot FROM public.ferias_setores WHERE id=c.setor_titular_id;
  SELECT * INTO saldo FROM escala_trabalho_privado.escala_trabalho_saldo(c.id,s.dia);
  NEW.debito_snapshot_minutos:=saldo.debito_minutos;
  NEW.credito_snapshot_minutos:=saldo.credito_minutos;
  NEW.minutos_previstos_snapshot:=s.minutos_previstos;
  NEW.snapshot_em:=now();
 END IF;
 IF NEW.status='ativo' THEN
  SELECT ss.unidade INTO unidade_anterior FROM public.escala_trabalho_alocacoes a JOIN public.escala_trabalho_sabados ss ON ss.id=a.sabado_id WHERE a.colaborador_id=NEW.colaborador_id AND a.dia=NEW.dia AND a.status='ativo' AND a.id<>NEW.id;
  IF FOUND THEN RAISE EXCEPTION '% já está alocado em % no dia %. Para mudar de unidade, use Transferir.',NEW.nome_snapshot,CASE WHEN unidade_anterior='bessa' THEN 'Bessa' ELSE 'Tambaú' END,to_char(NEW.dia,'DD/MM/YYYY'); END IF;
  impedimento:=escala_trabalho_privado.impedimento(NEW.colaborador_id,NEW.dia);
  IF impedimento IS NOT NULL THEN RAISE EXCEPTION '% está em % no dia % e não pode ser alocado. Mantenha o grupo sem ele ou escolha um substituto.',NEW.nome_snapshot,impedimento,to_char(NEW.dia,'DD/MM/YYYY'); END IF;
  IF NEW.grupo_dia_id IS NOT NULL THEN
   SELECT * INTO STRICT g FROM public.escala_trabalho_grupos_dia WHERE id=NEW.grupo_dia_id;
   IF g.status<>'ativo' OR g.sabado_id<>NEW.sabado_id THEN RAISE EXCEPTION 'O grupo não está ativo nesta unidade e data.'; END IF;
   IF TG_OP='INSERT' THEN NEW.grupo_nome_snapshot:=g.nome_snapshot; SELECT coalesce(is_lider,false) INTO NEW.lider_snapshot FROM public.escala_trabalho_grupo_membros WHERE grupo_id=g.grupo_id AND colaborador_id=NEW.colaborador_id; NEW.lider_snapshot:=coalesce(NEW.lider_snapshot,false); END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_alocacao_validar() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER escala_alocacao_validar BEFORE INSERT OR UPDATE ON public.escala_trabalho_alocacoes FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_alocacao_validar();
CREATE TRIGGER escala_grupo_dia_validar BEFORE INSERT OR UPDATE ON public.escala_trabalho_grupos_dia FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_alocacao_validar();

CREATE FUNCTION escala_trabalho_privado.alocar_individual(p_chave uuid,p_sabado uuid,p_colaborador uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.escala_trabalho_alocacoes; d date; r uuid;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO a FROM public.escala_trabalho_alocacoes WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF (a.sabado_id,a.colaborador_id,a.created_by,a.status) IS DISTINCT FROM (p_sabado,p_colaborador,auth.uid(),'ativo'::text) THEN RAISE EXCEPTION 'Esta alocação já foi registrada com outros dados.'; END IF;
  RETURN a.id;
 END IF;
 SELECT dia INTO STRICT d FROM public.escala_trabalho_sabados WHERE id=p_sabado;
 INSERT INTO public.escala_trabalho_alocacoes(chave_operacao,sabado_id,dia,colaborador_id) VALUES(p_chave,p_sabado,d,p_colaborador) RETURNING id INTO r;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.alocar_individual(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.alocar_individual(uuid,uuid,uuid) TO authenticated;
CREATE FUNCTION public.escala_trabalho_alocar_individual(p_chave uuid,p_sabado uuid,p_colaborador uuid) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT escala_trabalho_privado.alocar_individual(p_chave,p_sabado,p_colaborador) $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_alocar_individual(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_alocar_individual(uuid,uuid,uuid) TO authenticated;