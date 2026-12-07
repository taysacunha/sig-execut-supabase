CREATE TABLE public.escala_trabalho_presenca_operacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chave_operacao uuid NOT NULL UNIQUE,
 descricao text NOT NULL CHECK(length(btrim(descricao))>=5), dados jsonb NOT NULL,
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','estornado')),
 estorno_justificativa text, created_by uuid DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0)
);
GRANT SELECT ON public.escala_trabalho_presenca_operacoes TO authenticated;
GRANT ALL ON public.escala_trabalho_presenca_operacoes TO service_role;
ALTER TABLE public.escala_trabalho_presenca_operacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY presenca_operacoes_ver ON public.escala_trabalho_presenca_operacoes FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));

CREATE TABLE public.escala_trabalho_presenca_vinculos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operacao_id uuid NOT NULL REFERENCES public.escala_trabalho_presenca_operacoes(id) ON DELETE RESTRICT,
 alocacao_id uuid NOT NULL REFERENCES public.escala_trabalho_alocacoes(id) ON DELETE RESTRICT,
 tipo text NOT NULL CHECK(tipo IN ('presenca','baixa','lote')), registro_id uuid NOT NULL,
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','estornado')),
 estorno_justificativa text, created_by uuid DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0),
 UNIQUE(operacao_id,alocacao_id,tipo,registro_id)
);
GRANT SELECT ON public.escala_trabalho_presenca_vinculos TO authenticated;
GRANT ALL ON public.escala_trabalho_presenca_vinculos TO service_role;
ALTER TABLE public.escala_trabalho_presenca_vinculos ENABLE ROW LEVEL SECURITY;
CREATE POLICY presenca_vinculos_ver ON public.escala_trabalho_presenca_vinculos FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_presenca_vinculos_alocacao ON public.escala_trabalho_presenca_vinculos(alocacao_id,status,tipo);
CREATE INDEX escala_presenca_vinculos_operacao ON public.escala_trabalho_presenca_vinculos(operacao_id,status);

CREATE FUNCTION public.escala_trabalho_presenca_registro_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'O histórico da presença não pode ser apagado.'; END IF;
 NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN NEW.created_by:=auth.uid(); RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
  RAISE EXCEPTION 'Identificação e autoria do registro não podem ser alteradas.';
 END IF;
 IF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) OR OLD.status='estornado' OR NEW.status<>'estornado' THEN
  RAISE EXCEPTION 'O vínculo histórico só pode ser estornado, sem reativação ou alteração dos dados.';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_presenca_registro_validar() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER escala_presenca_operacao_validar BEFORE INSERT OR UPDATE OR DELETE ON public.escala_trabalho_presenca_operacoes FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_presenca_registro_validar();
CREATE TRIGGER escala_presenca_vinculo_validar BEFORE INSERT OR UPDATE OR DELETE ON public.escala_trabalho_presenca_vinculos FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_presenca_registro_validar();
CREATE TRIGGER escala_presenca_operacao_auditar AFTER INSERT OR UPDATE OR DELETE ON public.escala_trabalho_presenca_operacoes FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_auditar();
CREATE TRIGGER escala_presenca_vinculo_auditar AFTER INSERT OR UPDATE OR DELETE ON public.escala_trabalho_presenca_vinculos FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_auditar();

CREATE OR REPLACE FUNCTION public.escala_trabalho_alocacao_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
  IF (to_jsonb(NEW)-ARRAY['status','justificativa','updated_at','sabado_id','grupo_dia_id','saldo_snapshot_minutos','saldo_total_snapshot_minutos','minutos_previstos_snapshot','presenca','minutos_trabalhados','presenca_confirmada_em','presenca_confirmada_por']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','justificativa','updated_at','sabado_id','grupo_dia_id','saldo_snapshot_minutos','saldo_total_snapshot_minutos','minutos_previstos_snapshot','presenca','minutos_trabalhados','presenca_confirmada_em','presenca_confirmada_por']) OR OLD.status='cancelado' THEN RAISE EXCEPTION 'Os dados e saldos históricos desta alocação não podem ser alterados.'; END IF;
  IF OLD.presenca='pendente' AND NEW.presenca<>'pendente' AND (NEW.presenca_confirmada_em IS NULL OR NEW.presenca_confirmada_por IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'A confirmação precisa registrar data e autor.'; END IF;
  IF OLD.presenca<>'pendente' AND NEW.presenca=OLD.presenca AND (NEW.minutos_trabalhados,NEW.presenca_confirmada_em,NEW.presenca_confirmada_por) IS DISTINCT FROM (OLD.minutos_trabalhados,OLD.presenca_confirmada_em,OLD.presenca_confirmada_por) THEN RAISE EXCEPTION 'Para corrigir a presença, desfaça a confirmação e registre novamente.'; END IF;
  IF OLD.presenca<>'pendente' AND NEW.presenca='pendente' AND EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.alocacao_id=OLD.id AND v.tipo='presenca' AND v.status='ativo') THEN RAISE EXCEPTION 'Desfaça primeiro os lançamentos vinculados a esta presença.'; END IF;
  IF OLD.presenca<>'pendente' AND NEW.presenca<>'pendente' AND (NEW.status<>OLD.status OR NEW.sabado_id<>OLD.sabado_id) THEN RAISE EXCEPTION 'Desfaça a confirmação e seus lançamentos antes de transferir ou cancelar.'; END IF;
 ELSE
  IF NEW.presenca<>'pendente' THEN RAISE EXCEPTION 'A alocação deve ser criada com presença pendente.'; END IF;
  SELECT * INTO STRICT c FROM public.ferias_colaboradores WHERE id=NEW.colaborador_id;
  IF c.status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Este colaborador está inativo e não pode ser alocado.'; END IF;
  NEW.nome_snapshot:=c.nome;
  SELECT nome INTO NEW.unidade_cadastro_snapshot FROM public.ferias_unidades WHERE id=c.unidade_id;
  SELECT nome INTO NEW.setor_snapshot FROM public.ferias_setores WHERE id=c.setor_titular_id;
  SELECT * INTO saldo FROM escala_trabalho_privado.saldo_detalhado(c.id,s.dia);
  NEW.debito_snapshot_minutos:=saldo.debito_minutos;
  NEW.credito_snapshot_minutos:=saldo.credito_disponivel_minutos;
  NEW.he_reservada_snapshot_minutos:=saldo.he_reservada_minutos;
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

CREATE FUNCTION escala_trabalho_privado.confirmar_presenca(p_chave uuid,p_itens jsonb,p_justificativa text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE op public.escala_trabalho_presenca_operacoes; item jsonb; a public.escala_trabalho_alocacoes; h record;
 ids uuid[]; j text:=btrim(coalesce(p_justificativa,'')); minutos integer; restante integer; disponivel bigint; usar integer; aplicar boolean;
 baixa uuid; lote uuid; operacao uuid;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens)=0 OR length(j)<5 THEN RAISE EXCEPTION 'Selecione ao menos uma pessoa e informe a justificativa da conferência (mínimo de 5 caracteres).'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO op FROM public.escala_trabalho_presenca_operacoes WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF op.created_by IS DISTINCT FROM auth.uid() OR op.status<>'ativo' OR op.descricao<>j OR op.dados<>p_itens THEN RAISE EXCEPTION 'Esta conferência já foi registrada com outros dados. Atualize a tela antes de tentar novamente.'; END IF;
  RETURN (SELECT count(*)::integer FROM public.escala_trabalho_presenca_vinculos v WHERE v.operacao_id=op.id AND v.tipo='presenca' AND v.status='ativo');
 END IF;
 SELECT array_agg(x.id ORDER BY x.id) INTO ids FROM (SELECT DISTINCT (i->>'alocacao_id')::uuid AS id FROM jsonb_array_elements(p_itens) i) x;
 IF ids IS NULL OR cardinality(ids)<>jsonb_array_length(p_itens) THEN RAISE EXCEPTION 'Não repita a mesma pessoa na conferência.'; END IF;
 PERFORM 1 FROM public.escala_trabalho_alocacoes a WHERE a.id=ANY(ids) ORDER BY a.colaborador_id FOR UPDATE;
 IF (SELECT count(*) FROM public.escala_trabalho_alocacoes a WHERE a.id=ANY(ids) AND a.status='ativo' AND a.presenca='pendente')<>cardinality(ids) THEN RAISE EXCEPTION 'Uma ou mais presenças já foram confirmadas ou as alocações foram removidas. Atualize a tela.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_itens) i JOIN public.escala_trabalho_alocacoes a ON a.id=(i->>'alocacao_id')::uuid WHERE a.updated_at IS DISTINCT FROM (i->>'updated_at')::timestamptz) THEN RAISE EXCEPTION 'A escala mudou desde a abertura desta janela. Atualize e confira novamente.'; END IF;
 INSERT INTO public.escala_trabalho_presenca_operacoes(chave_operacao,descricao,dados) VALUES(p_chave,j,p_itens) RETURNING id INTO operacao;
 FOR item IN SELECT i FROM jsonb_array_elements(p_itens) i ORDER BY i->>'alocacao_id' LOOP
  SELECT * INTO a FROM public.escala_trabalho_alocacoes WHERE id=(item->>'alocacao_id')::uuid;
  aplicar:=coalesce((item->>'aplicar_sugestao')::boolean,false);
  IF item->>'presenca'='presente' THEN
   minutos:=(item->>'minutos_trabalhados')::integer;
   IF minutos IS NULL OR minutos<=0 THEN RAISE EXCEPTION 'Informe minutos trabalhados positivos para %.',a.nome_snapshot; END IF;
  ELSIF item->>'presenca'='ausente' THEN
   IF aplicar THEN RAISE EXCEPTION 'Ausência não gera débito automaticamente. Faça um lançamento manual de falta, se necessário.'; END IF;
   minutos:=0;
  ELSE RAISE EXCEPTION 'Situação de presença inválida para %.',a.nome_snapshot; END IF;
  IF a.presenca='pendente' AND item->>'presenca'='presente' AND aplicar THEN
   restante:=minutos;
   FOR h IN SELECT o.id,o.minutos FROM public.escala_trabalho_horas o WHERE o.colaborador_id=a.colaborador_id AND o.natureza='debito' AND o.status='ativo' AND o.dia<=a.dia ORDER BY o.dia,o.created_at,o.id LOOP
    EXIT WHEN restante<=0;
    SELECT o.minutos-coalesce((SELECT sum(b.minutos) FROM public.escala_trabalho_baixas b WHERE b.origem_id=o.id AND b.status='ativo'),0) INTO disponivel FROM public.escala_trabalho_horas o WHERE o.id=h.id;
    IF disponivel>0 THEN
     usar:=least(restante,disponivel)::integer;
     baixa:=escala_trabalho_privado.escala_trabalho_compensar(gen_random_uuid(),h.id,a.dia,usar,'trabalho_sabado',j);
     INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) VALUES(operacao,a.id,'baixa',baixa);
     restante:=restante-usar;
    END IF;
   END LOOP;
   IF restante>0 THEN
    lote:=escala_trabalho_privado.escala_trabalho_lancar_lote(gen_random_uuid(),ARRAY[a.colaborador_id],a.dia,'credito',restante,'trabalho_sabado',j);
    INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) VALUES(operacao,a.id,'lote',lote);
   END IF;
  END IF;
  UPDATE public.escala_trabalho_alocacoes SET presenca=item->>'presenca',minutos_trabalhados=minutos,presenca_confirmada_em=now(),presenca_confirmada_por=auth.uid() WHERE id=a.id;
  INSERT INTO public.escala_trabalho_presenca_vinculos(operacao_id,alocacao_id,tipo,registro_id) VALUES(operacao,a.id,'presenca',a.id);
 END LOOP;
 RETURN cardinality(ids);
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.confirmar_presenca(uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.confirmar_presenca(uuid,jsonb,text) TO authenticated;

CREATE FUNCTION escala_trabalho_privado.desfazer_presenca(p_alocacoes uuid[],p_justificativa text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.escala_trabalho_alocacoes; operacao uuid; j text:=btrim(coalesce(p_justificativa,'')); ids uuid[]; baixas uuid[]; origens uuid[];
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF coalesce(cardinality(p_alocacoes),0)=0 OR length(j)<5 THEN RAISE EXCEPTION 'Selecione presenças confirmadas e informe a justificativa (mínimo de 5 caracteres).'; END IF;
 SELECT array_agg(DISTINCT x ORDER BY x) INTO ids FROM unnest(p_alocacoes) x;
 PERFORM 1 FROM public.escala_trabalho_alocacoes a WHERE a.id=ANY(ids) ORDER BY a.colaborador_id FOR UPDATE;
 IF (SELECT count(*) FROM public.escala_trabalho_alocacoes a WHERE a.id=ANY(ids) AND a.status='ativo' AND a.presenca<>'pendente')<>cardinality(ids) THEN RAISE EXCEPTION 'Uma ou mais presenças já foram desfeitas ou as alocações foram removidas. Atualize a tela.'; END IF;
 FOR a IN SELECT * FROM public.escala_trabalho_alocacoes WHERE id=ANY(ids) ORDER BY colaborador_id LOOP
  SELECT v.operacao_id INTO operacao FROM public.escala_trabalho_presenca_vinculos v WHERE v.alocacao_id=a.id AND v.tipo='presenca' AND v.status='ativo' ORDER BY v.created_at DESC LIMIT 1 FOR UPDATE;
  IF operacao IS NULL THEN RAISE EXCEPTION 'Não foi encontrada a operação de presença de %.',a.nome_snapshot; END IF;
  SELECT array_agg(b.id ORDER BY b.id) INTO baixas FROM public.escala_trabalho_presenca_vinculos v JOIN public.escala_trabalho_baixas b ON b.id=v.registro_id WHERE v.operacao_id=operacao AND v.alocacao_id=a.id AND v.tipo='baixa' AND v.status='ativo' AND b.status='ativo';
  IF baixas IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_baixas(baixas,j); END IF;
  SELECT array_agg(DISTINCT h.id ORDER BY h.id) INTO origens FROM public.escala_trabalho_presenca_vinculos v JOIN public.escala_trabalho_horas h ON h.lote_id=v.registro_id AND h.colaborador_id=a.colaborador_id WHERE v.operacao_id=operacao AND v.alocacao_id=a.id AND v.tipo='lote' AND v.status='ativo' AND h.status='ativo';
  IF origens IS NOT NULL THEN PERFORM escala_trabalho_privado.escala_trabalho_estornar_horas(origens,j); END IF;
  UPDATE public.escala_trabalho_presenca_vinculos SET status='estornado',estorno_justificativa=j WHERE operacao_id=operacao AND alocacao_id=a.id AND status='ativo';
  UPDATE public.escala_trabalho_alocacoes SET presenca='pendente',minutos_trabalhados=NULL,presenca_confirmada_em=NULL,presenca_confirmada_por=NULL WHERE id=a.id;
  UPDATE public.escala_trabalho_presenca_operacoes o SET status='estornado',estorno_justificativa=j WHERE o.id=operacao AND o.status='ativo' AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_presenca_vinculos v WHERE v.operacao_id=o.id AND v.tipo='presenca' AND v.status='ativo');
 END LOOP;
 RETURN cardinality(ids);
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.desfazer_presenca(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.desfazer_presenca(uuid[],text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_confirmar_presenca(p_chave uuid,p_itens jsonb,p_justificativa text) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT escala_trabalho_privado.confirmar_presenca(p_chave,p_itens,p_justificativa) $$;
CREATE FUNCTION public.escala_trabalho_desfazer_presenca(p_alocacoes uuid[],p_justificativa text) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT escala_trabalho_privado.desfazer_presenca(p_alocacoes,p_justificativa) $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_confirmar_presenca(uuid,jsonb,text),public.escala_trabalho_desfazer_presenca(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_confirmar_presenca(uuid,jsonb,text),public.escala_trabalho_desfazer_presenca(uuid[],text) TO authenticated;
COMMENT ON TABLE public.escala_trabalho_presenca_operacoes IS 'Conferência manual e idempotente de presença; a aplicação da sugestão é explícita e todos os itens são atômicos.';
COMMENT ON TABLE public.escala_trabalho_presenca_vinculos IS 'Vínculos auditáveis entre presença e baixas/créditos criados; o desfazimento estorna dependentes antes de reabrir a presença.';