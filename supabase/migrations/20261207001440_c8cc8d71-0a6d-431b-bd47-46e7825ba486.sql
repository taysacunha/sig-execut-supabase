ALTER TABLE public.escala_trabalho_grupos_dia ADD COLUMN chave_operacao uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX escala_grupos_dia_chave ON public.escala_trabalho_grupos_dia(chave_operacao);

DO $$ DECLARE def text; novo text; BEGIN
 def:=pg_get_functiondef('public.escala_trabalho_alocacao_validar()'::regprocedure);
 novo:=replace(def,'''saldo_snapshot_minutos'',''saldo_total_snapshot_minutos''','''saldo_snapshot_minutos'',''saldo_total_snapshot_minutos'',''minutos_previstos_snapshot''');
 novo:=replace(novo,'(NEW.status<>OLD.status OR NEW.sabado_id<>OLD.sabado_id)','(NEW.status<>OLD.status OR NEW.sabado_id<>OLD.sabado_id OR NEW.minutos_previstos_snapshot<>OLD.minutos_previstos_snapshot)');
 IF position('OR NEW.minutos_previstos_snapshot<>OLD.minutos_previstos_snapshot' in novo)=0 OR position('''saldo_total_snapshot_minutos'',''minutos_previstos_snapshot''' in novo)=0 THEN
  RAISE EXCEPTION 'Não foi possível ajustar a validação das alocações.';
 END IF;
 EXECUTE novo;
END $$;

CREATE FUNCTION public.escala_trabalho_sabado_horario() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.minutos_previstos IS DISTINCT FROM OLD.minutos_previstos THEN
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes WHERE sabado_id=NEW.id AND status='ativo' AND presenca<>'pendente') THEN
   RAISE EXCEPTION 'Há presenças confirmadas em % (%). Desfaça as confirmações antes de alterar o horário.',to_char(NEW.dia,'DD/MM/YYYY'),CASE WHEN NEW.unidade='bessa' THEN 'Bessa' ELSE 'Tambaú' END;
  END IF;
  UPDATE public.escala_trabalho_alocacoes SET minutos_previstos_snapshot=NEW.minutos_previstos WHERE sabado_id=NEW.id AND status='ativo';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_sabado_horario() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER escala_sabado_horario AFTER UPDATE ON public.escala_trabalho_sabados FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_sabado_horario();

CREATE FUNCTION escala_trabalho_privado.unidade_nome(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE p WHEN 'bessa' THEN 'Bessa' WHEN 'tambau' THEN 'Tambaú' ELSE p END $$;

CREATE FUNCTION escala_trabalho_privado.conflito(p_colaborador uuid,p_sabado uuid,p_ignorar uuid DEFAULT NULL) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.escala_trabalho_sabados; c public.ferias_colaboradores; a record; imp text; dia_txt text;
BEGIN
 SELECT * INTO s FROM public.escala_trabalho_sabados WHERE id=p_sabado;
 IF NOT FOUND THEN RETURN 'O sábado selecionado não foi encontrado. Atualize a tela.'; END IF;
 SELECT * INTO c FROM public.ferias_colaboradores WHERE id=p_colaborador;
 IF NOT FOUND THEN RETURN 'Colaborador não encontrado.'; END IF;
 dia_txt:=to_char(s.dia,'DD/MM/YYYY');
 IF c.status IS DISTINCT FROM 'ativo' THEN RETURN format('%s está inativo e não pode ser alocado.',c.nome); END IF;
 SELECT x.id,x.sabado_id,ss.unidade,CASE WHEN x.grupo_dia_id IS NOT NULL THEN ', no grupo '||x.grupo_nome_snapshot ELSE ', individualmente' END AS como INTO a
 FROM public.escala_trabalho_alocacoes x JOIN public.escala_trabalho_sabados ss ON ss.id=x.sabado_id
 WHERE x.colaborador_id=p_colaborador AND x.dia=s.dia AND x.status='ativo' AND x.id IS DISTINCT FROM p_ignorar;
 IF FOUND THEN
  IF a.sabado_id=s.id THEN
   RETURN format('%s já está alocado em %s neste sábado (%s)%s.',c.nome,escala_trabalho_privado.unidade_nome(a.unidade),dia_txt,a.como);
  END IF;
  RETURN format('%s já está alocado em %s no dia %s%s. Não é possível estar nas duas unidades no mesmo dia; para ir para %s, use Transferir.',c.nome,escala_trabalho_privado.unidade_nome(a.unidade),dia_txt,a.como,escala_trabalho_privado.unidade_nome(s.unidade));
 END IF;
 imp:=escala_trabalho_privado.impedimento(p_colaborador,s.dia);
 IF imp IS NOT NULL THEN RETURN format('%s está em %s no dia %s e não pode ser alocado.',c.nome,imp,dia_txt); END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION escala_trabalho_privado.conferir(p_sabado uuid,p_colaboradores uuid[])
RETURNS TABLE(colaborador_id uuid,nome text,ativo boolean,impedimento text,alocacao_id uuid,alocacao_sabado_id uuid,alocacao_unidade text,alocacao_grupo text,mensagem text,debito_minutos bigint,credito_minutos bigint,he_reservada_minutos bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE d date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_view_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Você não tem permissão para consultar a Escala de Trabalho.' USING ERRCODE='42501'; END IF;
 SELECT s.dia INTO d FROM public.escala_trabalho_sabados s WHERE s.id=p_sabado;
 IF NOT FOUND THEN RAISE EXCEPTION 'O sábado selecionado não foi encontrado. Atualize a tela.'; END IF;
 RETURN QUERY SELECT c.id,c.nome,c.status IS NOT DISTINCT FROM 'ativo',escala_trabalho_privado.impedimento(c.id,d),a.id,a.sabado_id,ss.unidade,
  CASE WHEN a.grupo_dia_id IS NOT NULL THEN a.grupo_nome_snapshot END,escala_trabalho_privado.conflito(c.id,p_sabado),
  sd.debito_minutos,sd.credito_disponivel_minutos,sd.he_reservada_minutos
 FROM public.ferias_colaboradores c
 LEFT JOIN public.escala_trabalho_alocacoes a ON a.colaborador_id=c.id AND a.dia=d AND a.status='ativo'
 LEFT JOIN public.escala_trabalho_sabados ss ON ss.id=a.sabado_id
 CROSS JOIN LATERAL escala_trabalho_privado.saldo_detalhado(c.id,d) sd
 WHERE c.id=ANY(coalesce(p_colaboradores,'{}'::uuid[])) ORDER BY c.nome,c.id;
END $$;

CREATE FUNCTION escala_trabalho_privado.alocar_grupo(p_chave uuid,p_sabado uuid,p_grupo uuid,p_excluir uuid[],p_substitutos uuid[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.escala_trabalho_sabados; g public.escala_trabalho_grupos; gd public.escala_trabalho_grupos_dia; outro record;
 ids uuid[]; erros text; r uuid; excl uuid[]:=coalesce(p_excluir,'{}'::uuid[]); subs uuid[]:=coalesce(p_substitutos,'{}'::uuid[]);
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO gd FROM public.escala_trabalho_grupos_dia WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF (gd.sabado_id,gd.grupo_id) IS DISTINCT FROM (p_sabado,p_grupo) THEN RAISE EXCEPTION 'Esta operação já foi registrada com outros dados.'; END IF;
  RETURN gd.id;
 END IF;
 SELECT * INTO s FROM public.escala_trabalho_sabados WHERE id=p_sabado;
 IF NOT FOUND THEN RAISE EXCEPTION 'O sábado selecionado não foi encontrado. Atualize a tela.'; END IF;
 SELECT * INTO g FROM public.escala_trabalho_grupos WHERE id=p_grupo;
 IF NOT FOUND OR NOT g.ativo THEN RAISE EXCEPTION 'Este grupo está inativo ou não foi encontrado.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_grupo::text||s.dia::text,742));
 SELECT x.sabado_id,ss.unidade INTO outro FROM public.escala_trabalho_grupos_dia x JOIN public.escala_trabalho_sabados ss ON ss.id=x.sabado_id
 WHERE x.grupo_id=p_grupo AND x.dia=s.dia AND x.status='ativo';
 IF FOUND THEN
  IF outro.sabado_id=s.id THEN RAISE EXCEPTION 'O grupo % já está alocado em % neste sábado (%).',g.nome,escala_trabalho_privado.unidade_nome(outro.unidade),to_char(s.dia,'DD/MM/YYYY'); END IF;
  RAISE EXCEPTION 'O grupo % já está alocado em % no dia %. Um grupo não pode estar nas duas unidades no mesmo dia; para trazê-lo para %, use Transferir grupo.',g.nome,escala_trabalho_privado.unidade_nome(outro.unidade),to_char(s.dia,'DD/MM/YYYY'),escala_trabalho_privado.unidade_nome(s.unidade);
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(subs) u WHERE u IN (SELECT m.colaborador_id FROM public.escala_trabalho_grupo_membros m WHERE m.grupo_id=p_grupo)) THEN
  RAISE EXCEPTION 'Um substituto não pode ser integrante do próprio grupo.';
 END IF;
 SELECT array_agg(DISTINCT t.x ORDER BY t.x) INTO ids FROM (
  SELECT m.colaborador_id AS x FROM public.escala_trabalho_grupo_membros m WHERE m.grupo_id=p_grupo AND NOT m.colaborador_id=ANY(excl)
  UNION SELECT u FROM unnest(subs) u) t;
 IF ids IS NULL THEN RAISE EXCEPTION 'Selecione ao menos um integrante para alocar o grupo.'; END IF;
 SELECT string_agg(t.m,E'\n') INTO erros FROM (SELECT escala_trabalho_privado.conflito(x,p_sabado) AS m FROM unnest(ids) x) t WHERE t.m IS NOT NULL;
 IF erros IS NOT NULL THEN RAISE EXCEPTION '%',erros; END IF;
 INSERT INTO public.escala_trabalho_grupos_dia(chave_operacao,grupo_id,sabado_id,dia,nome_snapshot) VALUES(p_chave,p_grupo,p_sabado,s.dia,g.nome) RETURNING id INTO r;
 INSERT INTO public.escala_trabalho_alocacoes(chave_operacao,sabado_id,dia,colaborador_id,grupo_dia_id)
 SELECT md5(p_chave::text||x::text)::uuid,p_sabado,s.dia,x,r FROM unnest(ids) x ORDER BY x;
 RETURN r;
END $$;

CREATE FUNCTION escala_trabalho_privado.alocar_pessoas(p_chave uuid,p_sabado uuid,p_colaboradores uuid[],p_grupo_dia uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.escala_trabalho_sabados; gd public.escala_trabalho_grupos_dia; ids uuid[]; erros text; n integer;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 IF coalesce(cardinality(p_colaboradores),0)=0 THEN RAISE EXCEPTION 'Selecione ao menos um colaborador.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO s FROM public.escala_trabalho_sabados WHERE id=p_sabado;
 IF NOT FOUND THEN RAISE EXCEPTION 'O sábado selecionado não foi encontrado. Atualize a tela.'; END IF;
 IF p_grupo_dia IS NOT NULL THEN
  SELECT * INTO gd FROM public.escala_trabalho_grupos_dia WHERE id=p_grupo_dia;
  IF NOT FOUND OR gd.status<>'ativo' OR gd.sabado_id<>p_sabado THEN RAISE EXCEPTION 'O grupo não está mais ativo nesta unidade e data. Atualize a tela.'; END IF;
 END IF;
 SELECT array_agg(DISTINCT x ORDER BY x) INTO ids FROM unnest(p_colaboradores) x
 WHERE NOT EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes a WHERE a.chave_operacao=md5(p_chave::text||x::text)::uuid);
 IF ids IS NULL THEN RETURN 0; END IF;
 SELECT string_agg(t.m,E'\n') INTO erros FROM (SELECT escala_trabalho_privado.conflito(x,p_sabado) AS m FROM unnest(ids) x) t WHERE t.m IS NOT NULL;
 IF erros IS NOT NULL THEN RAISE EXCEPTION '%',erros; END IF;
 INSERT INTO public.escala_trabalho_alocacoes(chave_operacao,sabado_id,dia,colaborador_id,grupo_dia_id)
 SELECT md5(p_chave::text||x::text)::uuid,p_sabado,s.dia,x,p_grupo_dia FROM unnest(ids) x ORDER BY x;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $$;

CREATE FUNCTION escala_trabalho_privado.cancelar_alocacoes(p_alocacoes uuid[],p_justificativa text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j text:=btrim(coalesce(p_justificativa,'')); n integer; gds uuid[]; confirmados text;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF length(j)<5 THEN RAISE EXCEPTION 'Informe a justificativa da remoção (mínimo de 5 caracteres).'; END IF;
 IF coalesce(cardinality(p_alocacoes),0)=0 THEN RAISE EXCEPTION 'Selecione ao menos uma alocação.'; END IF;
 PERFORM 1 FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) ORDER BY colaborador_id FOR UPDATE;
 IF (SELECT count(*) FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) AND status='ativo')<>(SELECT count(DISTINCT x) FROM unnest(p_alocacoes) x) THEN
  RAISE EXCEPTION 'Uma ou mais alocações já foram removidas ou transferidas. Atualize a tela e tente novamente.';
 END IF;
 SELECT string_agg(nome_snapshot,', ' ORDER BY nome_snapshot) INTO confirmados FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) AND presenca<>'pendente';
 IF confirmados IS NOT NULL THEN RAISE EXCEPTION 'A presença de % já foi confirmada. Desfaça a confirmação e seus lançamentos antes de remover.',confirmados; END IF;
 SELECT array_agg(DISTINCT grupo_dia_id) INTO gds FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) AND grupo_dia_id IS NOT NULL;
 UPDATE public.escala_trabalho_alocacoes SET status='cancelado',justificativa=j WHERE id=ANY(p_alocacoes);
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE public.escala_trabalho_grupos_dia gd SET status='cancelado',justificativa='Todos os integrantes foram removidos: '||j
 WHERE gd.id=ANY(coalesce(gds,'{}'::uuid[])) AND gd.status='ativo'
 AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes a WHERE a.grupo_dia_id=gd.id AND a.status='ativo');
 RETURN n;
END $$;

CREATE FUNCTION escala_trabalho_privado.cancelar_grupo_dia(p_grupo_dia uuid,p_justificativa text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j text:=btrim(coalesce(p_justificativa,'')); gd public.escala_trabalho_grupos_dia; n integer; confirmados text;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF length(j)<5 THEN RAISE EXCEPTION 'Informe a justificativa da remoção (mínimo de 5 caracteres).'; END IF;
 SELECT * INTO gd FROM public.escala_trabalho_grupos_dia WHERE id=p_grupo_dia FOR UPDATE;
 IF NOT FOUND OR gd.status<>'ativo' THEN RAISE EXCEPTION 'Este grupo já foi removido ou transferido. Atualize a tela e tente novamente.'; END IF;
 PERFORM 1 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd.id AND status='ativo' ORDER BY colaborador_id FOR UPDATE;
 SELECT string_agg(nome_snapshot,', ' ORDER BY nome_snapshot) INTO confirmados FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd.id AND status='ativo' AND presenca<>'pendente';
 IF confirmados IS NOT NULL THEN RAISE EXCEPTION 'A presença de % já foi confirmada. Desfaça a confirmação e seus lançamentos antes de remover o grupo.',confirmados; END IF;
 UPDATE public.escala_trabalho_alocacoes SET status='cancelado',justificativa=j WHERE grupo_dia_id=gd.id AND status='ativo';
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE public.escala_trabalho_grupos_dia SET status='cancelado',justificativa=j WHERE id=gd.id;
 RETURN n;
END $$;

CREATE FUNCTION escala_trabalho_privado.transferir_alocacoes(p_chave uuid,p_alocacoes uuid[],p_sabado_destino uuid,p_observacao text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE dest public.escala_trabalho_sabados; a record; erros text[]:='{}'; m text; n integer:=0; gds uuid[];
 obs text:=nullif(btrim(coalesce(p_observacao,'')),''); j text;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 IF coalesce(cardinality(p_alocacoes),0)=0 THEN RAISE EXCEPTION 'Selecione ao menos uma alocação.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO dest FROM public.escala_trabalho_sabados WHERE id=p_sabado_destino;
 IF NOT FOUND THEN RAISE EXCEPTION 'O sábado de destino não foi encontrado. Defina o horário dele e tente novamente.'; END IF;
 PERFORM 1 FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) ORDER BY colaborador_id FOR UPDATE;
 IF (SELECT count(*) FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) AND status='ativo')<>(SELECT count(DISTINCT x) FROM unnest(p_alocacoes) x) THEN
  RAISE EXCEPTION 'Uma ou mais alocações já foram removidas ou transferidas. Atualize a tela e tente novamente.';
 END IF;
 FOR a IN SELECT x.*,ss.unidade AS unidade_origem FROM public.escala_trabalho_alocacoes x JOIN public.escala_trabalho_sabados ss ON ss.id=x.sabado_id WHERE x.id=ANY(p_alocacoes) ORDER BY x.colaborador_id LOOP
  IF a.sabado_id=dest.id THEN erros:=erros||format('%s já está em %s neste sábado.',a.nome_snapshot,escala_trabalho_privado.unidade_nome(dest.unidade)); CONTINUE; END IF;
  IF a.presenca<>'pendente' THEN erros:=erros||format('A presença de %s já foi confirmada. Desfaça a confirmação e seus lançamentos antes de transferir.',a.nome_snapshot); CONTINUE; END IF;
  m:=escala_trabalho_privado.conflito(a.colaborador_id,dest.id,CASE WHEN a.dia=dest.dia THEN a.id END);
  IF m IS NOT NULL THEN erros:=erros||m; END IF;
 END LOOP;
 IF cardinality(erros)>0 THEN RAISE EXCEPTION '%',array_to_string(erros,E'\n'); END IF;
 SELECT array_agg(DISTINCT grupo_dia_id) INTO gds FROM public.escala_trabalho_alocacoes WHERE id=ANY(p_alocacoes) AND grupo_dia_id IS NOT NULL;
 FOR a IN SELECT x.*,ss.unidade AS unidade_origem FROM public.escala_trabalho_alocacoes x JOIN public.escala_trabalho_sabados ss ON ss.id=x.sabado_id WHERE x.id=ANY(p_alocacoes) ORDER BY x.colaborador_id LOOP
  j:=format('Transferido de %s (%s) para %s (%s)',escala_trabalho_privado.unidade_nome(a.unidade_origem),to_char(a.dia,'DD/MM/YYYY'),escala_trabalho_privado.unidade_nome(dest.unidade),to_char(dest.dia,'DD/MM/YYYY'))||coalesce('. '||obs,'');
  IF a.dia=dest.dia THEN
   UPDATE public.escala_trabalho_alocacoes SET sabado_id=dest.id,grupo_dia_id=NULL,minutos_previstos_snapshot=dest.minutos_previstos,justificativa=j WHERE id=a.id;
  ELSE
   UPDATE public.escala_trabalho_alocacoes SET status='cancelado',justificativa=j WHERE id=a.id;
   INSERT INTO public.escala_trabalho_alocacoes(chave_operacao,sabado_id,dia,colaborador_id,grupo_nome_snapshot,justificativa)
   VALUES(md5(p_chave::text||a.id::text)::uuid,dest.id,dest.dia,a.colaborador_id,a.grupo_nome_snapshot,j);
  END IF;
  n:=n+1;
 END LOOP;
 UPDATE public.escala_trabalho_grupos_dia gd SET status='cancelado',justificativa='Todos os integrantes foram transferidos ou removidos.'
 WHERE gd.id=ANY(coalesce(gds,'{}'::uuid[])) AND gd.status='ativo'
 AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_alocacoes x WHERE x.grupo_dia_id=gd.id AND x.status='ativo');
 RETURN n;
END $$;

CREATE FUNCTION escala_trabalho_privado.transferir_grupo_dia(p_chave uuid,p_grupo_dia uuid,p_sabado_destino uuid,p_observacao text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE gd public.escala_trabalho_grupos_dia; ja public.escala_trabalho_grupos_dia; orig public.escala_trabalho_sabados; dest public.escala_trabalho_sabados;
 outro record; ids uuid[]; erros text; confirmados text; novo uuid; j text; obs text:=nullif(btrim(coalesce(p_observacao,'')),'');
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO ja FROM public.escala_trabalho_grupos_dia WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF ja.sabado_id IS DISTINCT FROM p_sabado_destino THEN RAISE EXCEPTION 'Esta operação já foi registrada com outros dados.'; END IF;
  RETURN ja.id;
 END IF;
 SELECT * INTO gd FROM public.escala_trabalho_grupos_dia WHERE id=p_grupo_dia FOR UPDATE;
 IF NOT FOUND OR gd.status<>'ativo' THEN RAISE EXCEPTION 'Este grupo já foi removido ou transferido. Atualize a tela e tente novamente.'; END IF;
 SELECT * INTO STRICT orig FROM public.escala_trabalho_sabados WHERE id=gd.sabado_id;
 SELECT * INTO dest FROM public.escala_trabalho_sabados WHERE id=p_sabado_destino;
 IF NOT FOUND THEN RAISE EXCEPTION 'O sábado de destino não foi encontrado. Defina o horário dele e tente novamente.'; END IF;
 IF dest.id=orig.id THEN RAISE EXCEPTION 'O grupo % já está em % neste sábado.',gd.nome_snapshot,escala_trabalho_privado.unidade_nome(dest.unidade); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_grupos WHERE id=gd.grupo_id AND ativo) THEN
  RAISE EXCEPTION 'O grupo-modelo % foi desativado. Reative-o em Estrutura ou transfira os integrantes individualmente.',gd.nome_snapshot;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(gd.grupo_id::text||dest.dia::text,742));
 SELECT ss.unidade INTO outro FROM public.escala_trabalho_grupos_dia x JOIN public.escala_trabalho_sabados ss ON ss.id=x.sabado_id
 WHERE x.grupo_id=gd.grupo_id AND x.dia=dest.dia AND x.status='ativo' AND x.id<>gd.id;
 IF FOUND THEN RAISE EXCEPTION 'O grupo % já está alocado em % no dia %.',gd.nome_snapshot,escala_trabalho_privado.unidade_nome(outro.unidade),to_char(dest.dia,'DD/MM/YYYY'); END IF;
 PERFORM 1 FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd.id AND status='ativo' ORDER BY colaborador_id FOR UPDATE;
 SELECT array_agg(id ORDER BY colaborador_id) INTO ids FROM public.escala_trabalho_alocacoes WHERE grupo_dia_id=gd.id AND status='ativo';
 IF ids IS NULL THEN RAISE EXCEPTION 'Este grupo não tem integrantes ativos para transferir.'; END IF;
 SELECT string_agg(nome_snapshot,', ' ORDER BY nome_snapshot) INTO confirmados FROM public.escala_trabalho_alocacoes WHERE id=ANY(ids) AND presenca<>'pendente';
 IF confirmados IS NOT NULL THEN RAISE EXCEPTION 'A presença de % já foi confirmada. Desfaça a confirmação e seus lançamentos antes de transferir o grupo.',confirmados; END IF;
 SELECT string_agg(t.m,E'\n') INTO erros FROM (
  SELECT escala_trabalho_privado.conflito(x.colaborador_id,dest.id,CASE WHEN x.dia=dest.dia THEN x.id END) AS m
  FROM public.escala_trabalho_alocacoes x WHERE x.id=ANY(ids) ORDER BY x.nome_snapshot) t WHERE t.m IS NOT NULL;
 IF erros IS NOT NULL THEN RAISE EXCEPTION E'%\nRemova ou transfira essas pessoas individualmente antes de transferir o grupo.',erros; END IF;
 j:=format('Grupo transferido de %s (%s) para %s (%s)',escala_trabalho_privado.unidade_nome(orig.unidade),to_char(orig.dia,'DD/MM/YYYY'),escala_trabalho_privado.unidade_nome(dest.unidade),to_char(dest.dia,'DD/MM/YYYY'))||coalesce('. '||obs,'');
 IF orig.dia=dest.dia THEN
  UPDATE public.escala_trabalho_alocacoes SET grupo_dia_id=NULL WHERE id=ANY(ids);
  UPDATE public.escala_trabalho_grupos_dia SET status='cancelado',justificativa=j WHERE id=gd.id;
  INSERT INTO public.escala_trabalho_grupos_dia(chave_operacao,grupo_id,sabado_id,dia,nome_snapshot) VALUES(p_chave,gd.grupo_id,dest.id,dest.dia,gd.nome_snapshot) RETURNING id INTO novo;
  UPDATE public.escala_trabalho_alocacoes SET sabado_id=dest.id,grupo_dia_id=novo,minutos_previstos_snapshot=dest.minutos_previstos,justificativa=j WHERE id=ANY(ids);
 ELSE
  UPDATE public.escala_trabalho_alocacoes SET status='cancelado',justificativa=j WHERE id=ANY(ids);
  UPDATE public.escala_trabalho_grupos_dia SET status='cancelado',justificativa=j WHERE id=gd.id;
  INSERT INTO public.escala_trabalho_grupos_dia(chave_operacao,grupo_id,sabado_id,dia,nome_snapshot) VALUES(p_chave,gd.grupo_id,dest.id,dest.dia,gd.nome_snapshot) RETURNING id INTO novo;
  INSERT INTO public.escala_trabalho_alocacoes(chave_operacao,sabado_id,dia,colaborador_id,grupo_dia_id,justificativa)
  SELECT md5(p_chave::text||x.id::text)::uuid,dest.id,dest.dia,x.colaborador_id,novo,j FROM public.escala_trabalho_alocacoes x WHERE x.id=ANY(ids) ORDER BY x.colaborador_id;
 END IF;
 RETURN novo;
END $$;

CREATE FUNCTION public.escala_trabalho_conferir(p_sabado uuid,p_colaboradores uuid[])
RETURNS TABLE(colaborador_id uuid,nome text,ativo boolean,impedimento text,alocacao_id uuid,alocacao_sabado_id uuid,alocacao_unidade text,alocacao_grupo text,mensagem text,debito_minutos bigint,credito_minutos bigint,he_reservada_minutos bigint)
LANGUAGE sql STABLE SET search_path=public AS $$ SELECT * FROM escala_trabalho_privado.conferir(p_sabado,p_colaboradores) $$;
CREATE FUNCTION public.escala_trabalho_alocar_grupo(p_chave uuid,p_sabado uuid,p_grupo uuid,p_excluir uuid[],p_substitutos uuid[]) RETURNS uuid
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.alocar_grupo(p_chave,p_sabado,p_grupo,p_excluir,p_substitutos) $$;
CREATE FUNCTION public.escala_trabalho_alocar_pessoas(p_chave uuid,p_sabado uuid,p_colaboradores uuid[],p_grupo_dia uuid) RETURNS integer
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.alocar_pessoas(p_chave,p_sabado,p_colaboradores,p_grupo_dia) $$;
CREATE FUNCTION public.escala_trabalho_cancelar_alocacoes(p_alocacoes uuid[],p_justificativa text) RETURNS integer
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.cancelar_alocacoes(p_alocacoes,p_justificativa) $$;
CREATE FUNCTION public.escala_trabalho_cancelar_grupo_dia(p_grupo_dia uuid,p_justificativa text) RETURNS integer
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.cancelar_grupo_dia(p_grupo_dia,p_justificativa) $$;
CREATE FUNCTION public.escala_trabalho_transferir_alocacoes(p_chave uuid,p_alocacoes uuid[],p_sabado_destino uuid,p_observacao text) RETURNS integer
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.transferir_alocacoes(p_chave,p_alocacoes,p_sabado_destino,p_observacao) $$;
CREATE FUNCTION public.escala_trabalho_transferir_grupo_dia(p_chave uuid,p_grupo_dia uuid,p_sabado_destino uuid,p_observacao text) RETURNS uuid
LANGUAGE sql SET search_path=public AS $$ SELECT escala_trabalho_privado.transferir_grupo_dia(p_chave,p_grupo_dia,p_sabado_destino,p_observacao) $$;

REVOKE ALL ON FUNCTION escala_trabalho_privado.unidade_nome(text),escala_trabalho_privado.conflito(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION escala_trabalho_privado.conferir(uuid,uuid[]),escala_trabalho_privado.alocar_grupo(uuid,uuid,uuid,uuid[],uuid[]),escala_trabalho_privado.alocar_pessoas(uuid,uuid,uuid[],uuid),escala_trabalho_privado.cancelar_alocacoes(uuid[],text),escala_trabalho_privado.cancelar_grupo_dia(uuid,text),escala_trabalho_privado.transferir_alocacoes(uuid,uuid[],uuid,text),escala_trabalho_privado.transferir_grupo_dia(uuid,uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.conferir(uuid,uuid[]),escala_trabalho_privado.alocar_grupo(uuid,uuid,uuid,uuid[],uuid[]),escala_trabalho_privado.alocar_pessoas(uuid,uuid,uuid[],uuid),escala_trabalho_privado.cancelar_alocacoes(uuid[],text),escala_trabalho_privado.cancelar_grupo_dia(uuid,text),escala_trabalho_privado.transferir_alocacoes(uuid,uuid[],uuid,text),escala_trabalho_privado.transferir_grupo_dia(uuid,uuid,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.escala_trabalho_conferir(uuid,uuid[]),public.escala_trabalho_alocar_grupo(uuid,uuid,uuid,uuid[],uuid[]),public.escala_trabalho_alocar_pessoas(uuid,uuid,uuid[],uuid),public.escala_trabalho_cancelar_alocacoes(uuid[],text),public.escala_trabalho_cancelar_grupo_dia(uuid,text),public.escala_trabalho_transferir_alocacoes(uuid,uuid[],uuid,text),public.escala_trabalho_transferir_grupo_dia(uuid,uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_conferir(uuid,uuid[]),public.escala_trabalho_alocar_grupo(uuid,uuid,uuid,uuid[],uuid[]),public.escala_trabalho_alocar_pessoas(uuid,uuid,uuid[],uuid),public.escala_trabalho_cancelar_alocacoes(uuid[],text),public.escala_trabalho_cancelar_grupo_dia(uuid,text),public.escala_trabalho_transferir_alocacoes(uuid,uuid[],uuid,text),public.escala_trabalho_transferir_grupo_dia(uuid,uuid,uuid,text) TO authenticated;