CREATE TABLE public.escala_trabalho_grupos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL CHECK (length(btrim(nome))>0), descricao text,
 ativo boolean NOT NULL DEFAULT true, created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.escala_trabalho_grupos TO authenticated;
GRANT ALL ON public.escala_trabalho_grupos TO service_role;
ALTER TABLE public.escala_trabalho_grupos ENABLE ROW LEVEL SECURITY;
CREATE POLICY grupos_ver ON public.escala_trabalho_grupos FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE POLICY grupos_criar ON public.escala_trabalho_grupos FOR INSERT TO authenticated WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE POLICY grupos_editar ON public.escala_trabalho_grupos FOR UPDATE TO authenticated USING (public.can_edit_system((SELECT auth.uid()),'ferias')) WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE POLICY grupos_excluir ON public.escala_trabalho_grupos FOR DELETE TO authenticated USING (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE UNIQUE INDEX escala_grupo_nome_unico ON public.escala_trabalho_grupos (lower(btrim(nome))) WHERE ativo;

CREATE TABLE public.escala_trabalho_grupo_membros (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), grupo_id uuid NOT NULL REFERENCES public.escala_trabalho_grupos(id) ON DELETE CASCADE,
 colaborador_id uuid NOT NULL REFERENCES public.ferias_colaboradores(id) ON DELETE RESTRICT, is_lider boolean NOT NULL DEFAULT false,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(grupo_id,colaborador_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.escala_trabalho_grupo_membros TO authenticated;
GRANT ALL ON public.escala_trabalho_grupo_membros TO service_role;
ALTER TABLE public.escala_trabalho_grupo_membros ENABLE ROW LEVEL SECURITY;
CREATE POLICY membros_ver ON public.escala_trabalho_grupo_membros FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE POLICY membros_criar ON public.escala_trabalho_grupo_membros FOR INSERT TO authenticated WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE POLICY membros_editar ON public.escala_trabalho_grupo_membros FOR UPDATE TO authenticated USING (public.can_edit_system((SELECT auth.uid()),'ferias')) WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE POLICY membros_excluir ON public.escala_trabalho_grupo_membros FOR DELETE TO authenticated USING (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_membros_colaborador ON public.escala_trabalho_grupo_membros(colaborador_id);

CREATE TABLE public.escala_trabalho_sabados (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), dia date NOT NULL CHECK(extract(dow FROM dia)=6), unidade text NOT NULL CHECK(unidade IN ('bessa','tambau')),
 hora_inicio time NOT NULL, hora_fim time NOT NULL, minutos_previstos integer GENERATED ALWAYS AS ((extract(epoch FROM (hora_fim-hora_inicio))/60)::integer) STORED,
 observacoes text, created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(hora_fim>hora_inicio AND extract(second FROM hora_inicio)=0 AND extract(second FROM hora_fim)=0), UNIQUE(dia,unidade), UNIQUE(id,dia)
);
GRANT SELECT,INSERT,UPDATE ON public.escala_trabalho_sabados TO authenticated;
GRANT ALL ON public.escala_trabalho_sabados TO service_role;
ALTER TABLE public.escala_trabalho_sabados ENABLE ROW LEVEL SECURITY;
CREATE POLICY sabados_ver ON public.escala_trabalho_sabados FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE POLICY sabados_criar ON public.escala_trabalho_sabados FOR INSERT TO authenticated WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));
CREATE POLICY sabados_editar ON public.escala_trabalho_sabados FOR UPDATE TO authenticated USING (public.can_edit_system((SELECT auth.uid()),'ferias')) WITH CHECK (public.can_edit_system((SELECT auth.uid()),'ferias'));

CREATE TABLE public.escala_trabalho_grupos_dia (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), grupo_id uuid NOT NULL REFERENCES public.escala_trabalho_grupos(id) ON DELETE RESTRICT,
 sabado_id uuid NOT NULL, dia date NOT NULL, nome_snapshot text NOT NULL, status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','cancelado')),
 justificativa text, created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(sabado_id,dia) REFERENCES public.escala_trabalho_sabados(id,dia) ON DELETE RESTRICT, UNIQUE(id,sabado_id,dia)
);
GRANT SELECT ON public.escala_trabalho_grupos_dia TO authenticated;
GRANT ALL ON public.escala_trabalho_grupos_dia TO service_role;
ALTER TABLE public.escala_trabalho_grupos_dia ENABLE ROW LEVEL SECURITY;
CREATE POLICY grupos_dia_ver ON public.escala_trabalho_grupos_dia FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE UNIQUE INDEX escala_grupo_dia_unico ON public.escala_trabalho_grupos_dia(grupo_id,dia) WHERE status='ativo';

CREATE TABLE public.escala_trabalho_lotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chave_operacao uuid NOT NULL UNIQUE, descricao text NOT NULL CHECK(length(btrim(descricao))>0),
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','estornado')), estorno_justificativa text,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0)
);
GRANT SELECT ON public.escala_trabalho_lotes TO authenticated;
GRANT ALL ON public.escala_trabalho_lotes TO service_role;
ALTER TABLE public.escala_trabalho_lotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY lotes_ver ON public.escala_trabalho_lotes FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));

CREATE TABLE public.escala_trabalho_horas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lote_id uuid NOT NULL REFERENCES public.escala_trabalho_lotes(id) ON DELETE RESTRICT,
 colaborador_id uuid NOT NULL REFERENCES public.ferias_colaboradores(id) ON DELETE RESTRICT, dia date NOT NULL,
 natureza text NOT NULL CHECK(natureza IN ('debito','credito')), minutos integer NOT NULL CHECK(minutos>0),
 motivo text NOT NULL, justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','estornado')), estorno_justificativa text,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((natureza='debito' AND motivo IN ('atestado_medico','consulta_medica','falta','outros')) OR (natureza='credito' AND motivo IN ('trabalho_sabado','hora_extra','outros'))),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0), UNIQUE(lote_id,colaborador_id)
);
GRANT SELECT ON public.escala_trabalho_horas TO authenticated;
GRANT ALL ON public.escala_trabalho_horas TO service_role;
ALTER TABLE public.escala_trabalho_horas ENABLE ROW LEVEL SECURITY;
CREATE POLICY horas_ver ON public.escala_trabalho_horas FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_horas_colaborador_dia ON public.escala_trabalho_horas(colaborador_id,dia);

CREATE TABLE public.escala_trabalho_alocacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sabado_id uuid NOT NULL, dia date NOT NULL,
 colaborador_id uuid NOT NULL REFERENCES public.ferias_colaboradores(id) ON DELETE RESTRICT,
 grupo_dia_id uuid, grupo_nome_snapshot text, lider_snapshot boolean NOT NULL DEFAULT false,
 nome_snapshot text NOT NULL, unidade_cadastro_snapshot text, setor_snapshot text,
 debito_snapshot_minutos integer NOT NULL CHECK(debito_snapshot_minutos>=0), credito_snapshot_minutos integer NOT NULL CHECK(credito_snapshot_minutos>=0),
 saldo_snapshot_minutos integer GENERATED ALWAYS AS (credito_snapshot_minutos-debito_snapshot_minutos) STORED, snapshot_em timestamptz NOT NULL DEFAULT now(),
 minutos_previstos_snapshot integer NOT NULL CHECK(minutos_previstos_snapshot>0),
 presenca text NOT NULL DEFAULT 'pendente' CHECK(presenca IN ('pendente','presente','ausente')), minutos_trabalhados integer,
 presenca_confirmada_em timestamptz, presenca_confirmada_por uuid,
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','cancelado')), justificativa text,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(sabado_id,dia) REFERENCES public.escala_trabalho_sabados(id,dia) ON DELETE RESTRICT,
 FOREIGN KEY(grupo_dia_id,sabado_id,dia) REFERENCES public.escala_trabalho_grupos_dia(id,sabado_id,dia) ON DELETE RESTRICT,
 CHECK((presenca='pendente' AND minutos_trabalhados IS NULL) OR (presenca='ausente' AND minutos_trabalhados=0) OR (presenca='presente' AND minutos_trabalhados>0)),
 CHECK(status<>'cancelado' OR length(btrim(justificativa))>0)
);
GRANT SELECT ON public.escala_trabalho_alocacoes TO authenticated;
GRANT ALL ON public.escala_trabalho_alocacoes TO service_role;
ALTER TABLE public.escala_trabalho_alocacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY alocacoes_ver ON public.escala_trabalho_alocacoes FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE UNIQUE INDEX escala_colaborador_dia_unico ON public.escala_trabalho_alocacoes(colaborador_id,dia) WHERE status='ativo';
CREATE INDEX escala_alocacoes_sabado ON public.escala_trabalho_alocacoes(sabado_id);
CREATE INDEX escala_alocacoes_grupo ON public.escala_trabalho_alocacoes(grupo_dia_id);

CREATE TABLE public.escala_trabalho_quitacoes_he (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chave_operacao uuid NOT NULL UNIQUE,
 colaborador_id uuid NOT NULL REFERENCES public.ferias_colaboradores(id) ON DELETE RESTRICT,
 competencia date NOT NULL CHECK(extract(day FROM competencia)=1), dia date NOT NULL,
 status text NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','pago','estornado')), data_pagamento date,
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0), estorno_justificativa text,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((status='pago' AND data_pagamento IS NOT NULL AND data_pagamento>=dia) OR (status<>'pago' AND data_pagamento IS NULL)),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0)
);
GRANT SELECT ON public.escala_trabalho_quitacoes_he TO authenticated;
GRANT ALL ON public.escala_trabalho_quitacoes_he TO service_role;
ALTER TABLE public.escala_trabalho_quitacoes_he ENABLE ROW LEVEL SECURITY;
CREATE POLICY quitacoes_ver ON public.escala_trabalho_quitacoes_he FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_quitacoes_colaborador ON public.escala_trabalho_quitacoes_he(colaborador_id,competencia);

CREATE TABLE public.escala_trabalho_baixas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chave_operacao uuid NOT NULL UNIQUE,
 origem_id uuid NOT NULL REFERENCES public.escala_trabalho_horas(id) ON DELETE RESTRICT,
 dia date NOT NULL, minutos integer NOT NULL CHECK(minutos>0),
 tipo text NOT NULL CHECK(tipo IN ('compensacao','pagamento_he')), motivo text NOT NULL CHECK(motivo IN ('trabalho_sabado','folga','saida_antecipada','outros','pagamento_he')),
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0), quitacao_id uuid REFERENCES public.escala_trabalho_quitacoes_he(id) ON DELETE RESTRICT,
 valor_hora numeric(12,2), valor_total numeric(14,2) GENERATED ALWAYS AS (round(minutos::numeric/60*valor_hora,2)) STORED,
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','estornado')), estorno_justificativa text,
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((tipo='pagamento_he' AND quitacao_id IS NOT NULL AND valor_hora>0 AND motivo='pagamento_he') OR (tipo='compensacao' AND quitacao_id IS NULL AND valor_hora IS NULL AND motivo<>'pagamento_he')),
 CHECK(status<>'estornado' OR length(btrim(estorno_justificativa))>0)
);
GRANT SELECT ON public.escala_trabalho_baixas TO authenticated;
GRANT ALL ON public.escala_trabalho_baixas TO service_role;
ALTER TABLE public.escala_trabalho_baixas ENABLE ROW LEVEL SECURITY;
CREATE POLICY baixas_ver ON public.escala_trabalho_baixas FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_baixas_origem ON public.escala_trabalho_baixas(origem_id);
CREATE INDEX escala_baixas_quitacao ON public.escala_trabalho_baixas(quitacao_id);

CREATE TABLE public.escala_trabalho_auditoria (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tabela text NOT NULL, registro_id uuid NOT NULL, acao text NOT NULL,
 dados_anteriores jsonb, dados_novos jsonb, usuario_id uuid, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.escala_trabalho_auditoria TO authenticated;
GRANT ALL ON public.escala_trabalho_auditoria TO service_role;
ALTER TABLE public.escala_trabalho_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY auditoria_ver ON public.escala_trabalho_auditoria FOR SELECT TO authenticated USING (public.can_view_system((SELECT auth.uid()),'ferias'));
CREATE INDEX escala_auditoria_registro ON public.escala_trabalho_auditoria(registro_id,created_at);

CREATE FUNCTION public.escala_trabalho_exigir_edicao() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_edit_system(auth.uid(),'ferias') THEN
  RAISE EXCEPTION 'Você não tem permissão para alterar a Escala de Trabalho.' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_exigir_edicao() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.escala_trabalho_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.escala_trabalho_auditoria(tabela,registro_id,acao,dados_anteriores,dados_novos,usuario_id)
 VALUES(TG_TABLE_NAME,CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END,TG_OP,
 CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END,auth.uid());
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_auditar() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.escala_trabalho_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.escala_trabalho_horas; q public.escala_trabalho_quitacoes_he; consumido bigint;
BEGIN
 IF TG_OP='DELETE' THEN
  IF TG_TABLE_NAME NOT IN ('escala_trabalho_grupos','escala_trabalho_grupo_membros') THEN
   RAISE EXCEPTION 'Este registro possui histórico. Use cancelamento ou estorno justificado.';
  END IF;
  RETURN OLD;
 END IF;
 NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN NEW.created_by:=auth.uid();
 ELSE
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'Identificação e autoria do registro não podem ser alteradas.'; END IF;
 END IF;
 IF TG_TABLE_NAME='escala_trabalho_sabados' AND TG_OP='UPDATE' THEN
  IF (NEW.dia,NEW.unidade) IS DISTINCT FROM (OLD.dia,OLD.unidade) THEN RAISE EXCEPTION 'Dia e unidade não podem ser alterados; transfira as alocações.'; END IF;
 ELSIF TG_TABLE_NAME='escala_trabalho_horas' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.colaborador_id::text,741));
  IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) THEN RAISE EXCEPTION 'Para corrigir horas, estorne o lançamento e cadastre a correção.'; END IF;
   IF OLD.status='estornado' THEN RAISE EXCEPTION 'Um lançamento estornado não pode ser reutilizado.'; END IF;
   IF NEW.status='estornado' AND EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE origem_id=NEW.id AND status='ativo') THEN RAISE EXCEPTION 'Desfaça primeiro as compensações ou pagamentos vinculados a estas horas.'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='escala_trabalho_lotes' AND TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) OR OLD.status='estornado' THEN RAISE EXCEPTION 'Não é possível alterar ou reutilizar este lote.'; END IF;
  IF NEW.status='estornado' AND EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE lote_id=NEW.id AND status='ativo') THEN RAISE EXCEPTION 'Estorne todos os integrantes antes de encerrar o lote.'; END IF;
 ELSIF TG_TABLE_NAME='escala_trabalho_baixas' THEN
  SELECT * INTO STRICT o FROM public.escala_trabalho_horas WHERE id=NEW.origem_id;
  PERFORM pg_advisory_xact_lock(hashtextextended(o.colaborador_id::text,741));
  SELECT * INTO STRICT o FROM public.escala_trabalho_horas WHERE id=NEW.origem_id FOR UPDATE;
  IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['status','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','estorno_justificativa','updated_at']) OR OLD.status='estornado' THEN RAISE EXCEPTION 'Para corrigir uma baixa, estorne e registre novamente.'; END IF;
  END IF;
  IF NEW.dia<o.dia THEN RAISE EXCEPTION 'A baixa não pode ocorrer antes do lançamento de origem.'; END IF;
  IF NEW.status='ativo' THEN
   IF o.status<>'ativo' THEN RAISE EXCEPTION 'Estas horas foram estornadas e não podem ser utilizadas.'; END IF;
   SELECT coalesce(sum(minutos),0) INTO consumido FROM public.escala_trabalho_baixas WHERE origem_id=o.id AND status='ativo' AND id<>NEW.id;
   IF consumido+NEW.minutos>o.minutos THEN RAISE EXCEPTION 'Saldo insuficiente: restam % minuto(s); a baixa solicita %.',o.minutos-consumido,NEW.minutos; END IF;
  END IF;
  IF NEW.tipo='pagamento_he' THEN
   SELECT * INTO STRICT q FROM public.escala_trabalho_quitacoes_he WHERE id=NEW.quitacao_id FOR UPDATE;
   IF o.natureza<>'credito' OR q.colaborador_id<>o.colaborador_id OR NEW.dia<>q.dia THEN RAISE EXCEPTION 'Pagamento deve usar créditos do mesmo colaborador e data da quitação.'; END IF;
   IF TG_OP='INSERT' AND q.status<>'pendente' THEN RAISE EXCEPTION 'Não é possível incluir horas em uma quitação paga ou estornada.'; END IF;
   IF NEW.status='estornado' AND q.status<>'estornado' THEN RAISE EXCEPTION 'Estorne a quitação inteira para liberar as horas reservadas para pagamento.'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='escala_trabalho_quitacoes_he' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.colaborador_id::text,741));
  IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['status','data_pagamento','estorno_justificativa','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','data_pagamento','estorno_justificativa','updated_at']) OR OLD.status='estornado' THEN RAISE EXCEPTION 'Esta quitação não pode ser reutilizada; estorne e registre a correção.'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_validar() FROM PUBLIC,anon,authenticated;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['escala_trabalho_grupos','escala_trabalho_grupo_membros','escala_trabalho_sabados','escala_trabalho_grupos_dia','escala_trabalho_lotes','escala_trabalho_horas','escala_trabalho_alocacoes','escala_trabalho_quitacoes_he','escala_trabalho_baixas'] LOOP
  EXECUTE format('CREATE TRIGGER escala_validar BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_validar()',t);
  EXECUTE format('CREATE TRIGGER escala_auditar AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.escala_trabalho_auditar()',t);
 END LOOP;
END $$;

CREATE FUNCTION public.escala_trabalho_saldo(p_colaborador uuid,p_dia date DEFAULT CURRENT_DATE)
RETURNS TABLE(debito_minutos bigint,credito_minutos bigint,saldo_minutos bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_view_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Você não tem permissão para consultar os saldos.' USING ERRCODE='42501'; END IF;
 RETURN QUERY WITH restantes AS (
 SELECT h.natureza,h.minutos-coalesce((SELECT sum(b.minutos) FROM public.escala_trabalho_baixas b WHERE b.origem_id=h.id AND b.status='ativo' AND b.dia<=p_dia),0) AS minutos
 FROM public.escala_trabalho_horas h WHERE h.colaborador_id=p_colaborador AND h.status='ativo' AND h.dia<=p_dia
 ), s AS (SELECT coalesce(sum(minutos) FILTER(WHERE natureza='debito'),0)::bigint d,coalesce(sum(minutos) FILTER(WHERE natureza='credito'),0)::bigint c FROM restantes)
 SELECT d,c,c-d FROM s;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_saldo(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_saldo(uuid,date) TO authenticated;

CREATE FUNCTION public.escala_trabalho_lancar_lote(p_chave uuid,p_colaboradores uuid[],p_dia date,p_natureza text,p_minutos integer,p_motivo text,p_justificativa text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l uuid; c uuid; anterior public.escala_trabalho_lotes;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL OR p_colaboradores IS NULL OR cardinality(p_colaboradores)=0 OR p_dia IS NULL OR p_natureza IS NULL OR p_minutos IS NULL OR p_minutos<=0 OR p_motivo IS NULL OR coalesce(length(btrim(p_justificativa)),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_colaboradores) x WHERE x IS NULL) THEN RAISE EXCEPTION 'Informe colaboradores, dia, minutos positivos, motivo e justificativa.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO anterior FROM public.escala_trabalho_lotes WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF anterior.created_by<>auth.uid() OR anterior.status<>'ativo' OR anterior.descricao<>p_justificativa OR EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE lote_id=anterior.id AND (dia<>p_dia OR natureza<>p_natureza OR minutos<>p_minutos OR motivo<>p_motivo OR status<>'ativo')) OR (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(p_colaboradores) x) IS DISTINCT FROM (SELECT array_agg(colaborador_id ORDER BY colaborador_id) FROM public.escala_trabalho_horas WHERE lote_id=anterior.id) THEN RAISE EXCEPTION 'Esta operação já foi registrada com outros dados. Atualize a tela antes de tentar novamente.'; END IF;
  RETURN anterior.id;
 END IF;
 FOR c IN SELECT DISTINCT x FROM unnest(p_colaboradores) x ORDER BY x LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(c::text,741));
  IF NOT EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id=c AND status='ativo') THEN RAISE EXCEPTION 'Um colaborador selecionado está inativo ou não foi encontrado.'; END IF;
 END LOOP;
 INSERT INTO public.escala_trabalho_lotes(chave_operacao,descricao) VALUES(p_chave,p_justificativa) RETURNING id INTO l;
 INSERT INTO public.escala_trabalho_horas(lote_id,colaborador_id,dia,natureza,minutos,motivo,justificativa)
 SELECT l,x,p_dia,p_natureza,p_minutos,p_motivo,p_justificativa FROM (SELECT DISTINCT unnest(p_colaboradores) x) s;
 RETURN l;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_lancar_lote(uuid,uuid[],date,text,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_lancar_lote(uuid,uuid[],date,text,integer,text,text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_estornar_horas(p_origens uuid[],p_justificativa text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; l uuid;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF coalesce(cardinality(p_origens),0)=0 OR coalesce(length(btrim(p_justificativa)),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_origens) x LEFT JOIN public.escala_trabalho_horas h ON h.id=x WHERE h.id IS NULL OR h.status<>'ativo') THEN RAISE EXCEPTION 'Selecione lançamentos ativos e informe a justificativa do estorno.'; END IF;
 FOR c IN SELECT DISTINCT colaborador_id FROM public.escala_trabalho_horas WHERE id=ANY(p_origens) ORDER BY colaborador_id LOOP PERFORM pg_advisory_xact_lock(hashtextextended(c::text,741)); END LOOP;
 PERFORM 1 FROM public.escala_trabalho_horas WHERE id=ANY(p_origens) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE id=ANY(p_origens) AND status<>'ativo') THEN RAISE EXCEPTION 'Um lançamento foi alterado por outro usuário. Atualize a tela.'; END IF;
 UPDATE public.escala_trabalho_horas SET status='estornado',estorno_justificativa=p_justificativa WHERE id=ANY(p_origens);
 FOR l IN SELECT DISTINCT lote_id FROM public.escala_trabalho_horas WHERE id=ANY(p_origens) LOOP
  UPDATE public.escala_trabalho_lotes SET status='estornado',estorno_justificativa=p_justificativa WHERE id=l AND status='ativo' AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE lote_id=l AND status='ativo');
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_estornar_horas(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_estornar_horas(uuid[],text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_compensar(p_chave uuid,p_origem uuid,p_dia date,p_minutos integer,p_motivo text,p_justificativa text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.escala_trabalho_baixas; r uuid;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL THEN RAISE EXCEPTION 'A operação precisa de uma identificação para evitar duplicidades.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 SELECT * INTO b FROM public.escala_trabalho_baixas WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF (b.origem_id,b.dia,b.minutos,b.motivo,b.justificativa,b.created_by,b.tipo,b.status) IS DISTINCT FROM (p_origem,p_dia,p_minutos,p_motivo,p_justificativa,auth.uid(),'compensacao'::text,'ativo'::text) THEN RAISE EXCEPTION 'Esta operação já foi registrada com outros dados.'; END IF;
  RETURN b.id;
 END IF;
 INSERT INTO public.escala_trabalho_baixas(chave_operacao,origem_id,dia,minutos,tipo,motivo,justificativa) VALUES(p_chave,p_origem,p_dia,p_minutos,'compensacao',p_motivo,p_justificativa) RETURNING id INTO r;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_compensar(uuid,uuid,date,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_compensar(uuid,uuid,date,integer,text,text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_estornar_baixas(p_baixas uuid[],p_justificativa text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF coalesce(cardinality(p_baixas),0)=0 OR coalesce(length(btrim(p_justificativa)),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_baixas) x LEFT JOIN public.escala_trabalho_baixas b ON b.id=x WHERE b.id IS NULL OR b.status<>'ativo' OR b.tipo<>'compensacao') THEN RAISE EXCEPTION 'Selecione compensações ativas e justifique; pagamentos são estornados pela quitação.'; END IF;
 FOR c IN SELECT DISTINCT h.colaborador_id FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id WHERE b.id=ANY(p_baixas) ORDER BY h.colaborador_id LOOP PERFORM pg_advisory_xact_lock(hashtextextended(c::text,741)); END LOOP;
 PERFORM 1 FROM public.escala_trabalho_baixas WHERE id=ANY(p_baixas) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE id=ANY(p_baixas) AND status<>'ativo') THEN RAISE EXCEPTION 'Uma compensação já foi estornada por outro usuário.'; END IF;
 UPDATE public.escala_trabalho_baixas SET status='estornado',estorno_justificativa=p_justificativa WHERE id=ANY(p_baixas);
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_estornar_baixas(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_estornar_baixas(uuid[],text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_preparar_he(p_chave uuid,p_colaborador uuid,p_competencia date,p_dia date,p_itens jsonb,p_justificativa text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q uuid; i jsonb; anterior public.escala_trabalho_quitacoes_he;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_chave IS NULL OR p_colaborador IS NULL OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens)=0 THEN RAISE EXCEPTION 'Informe o colaborador e as horas que serão pagas.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_chave::text,740));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_colaborador::text,741));
 SELECT * INTO anterior FROM public.escala_trabalho_quitacoes_he WHERE chave_operacao=p_chave;
 IF FOUND THEN
  IF (anterior.colaborador_id,anterior.competencia,anterior.dia,anterior.justificativa,anterior.created_by,anterior.status) IS DISTINCT FROM (p_colaborador,p_competencia,p_dia,p_justificativa,auth.uid(),'pendente'::text) OR
   (SELECT jsonb_agg(jsonb_build_object('origem_id',origem_id,'minutos',minutos,'valor_hora',valor_hora) ORDER BY origem_id) FROM public.escala_trabalho_baixas WHERE quitacao_id=anterior.id AND status='ativo') IS DISTINCT FROM
   (SELECT jsonb_agg(jsonb_build_object('origem_id',(x->>'origem_id')::uuid,'minutos',(x->>'minutos')::integer,'valor_hora',(x->>'valor_hora')::numeric) ORDER BY (x->>'origem_id')::uuid) FROM jsonb_array_elements(p_itens) x) THEN RAISE EXCEPTION 'Esta operação já foi registrada com outros dados.'; END IF;
  RETURN anterior.id;
 END IF;
 INSERT INTO public.escala_trabalho_quitacoes_he(chave_operacao,colaborador_id,competencia,dia,justificativa) VALUES(p_chave,p_colaborador,p_competencia,p_dia,p_justificativa) RETURNING id INTO q;
 FOR i IN SELECT x FROM jsonb_array_elements(p_itens) x LOOP
  INSERT INTO public.escala_trabalho_baixas(chave_operacao,origem_id,dia,minutos,tipo,motivo,justificativa,quitacao_id,valor_hora)
  VALUES(gen_random_uuid(),(i->>'origem_id')::uuid,p_dia,(i->>'minutos')::integer,'pagamento_he','pagamento_he',p_justificativa,q,(i->>'valor_hora')::numeric);
 END LOOP;
 RETURN q;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_preparar_he(uuid,uuid,date,date,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_preparar_he(uuid,uuid,date,date,jsonb,text) TO authenticated;

CREATE FUNCTION public.escala_trabalho_atualizar_pagamento(p_quitacao uuid,p_esperado text,p_status text,p_data date,p_justificativa text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.escala_trabalho_quitacoes_he;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 SELECT * INTO STRICT q FROM public.escala_trabalho_quitacoes_he WHERE id=p_quitacao;
 PERFORM pg_advisory_xact_lock(hashtextextended(q.colaborador_id::text,741));
 SELECT * INTO STRICT q FROM public.escala_trabalho_quitacoes_he WHERE id=p_quitacao FOR UPDATE;
 IF q.status IS DISTINCT FROM p_esperado OR q.status='estornado' THEN RAISE EXCEPTION 'Esta quitação foi alterada. Atualize a tela antes de continuar.'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('pago','pendente','estornado') OR coalesce(length(btrim(p_justificativa)),0)=0 THEN RAISE EXCEPTION 'Informe a situação e a justificativa da alteração.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_baixas WHERE quitacao_id=q.id AND status='ativo') THEN RAISE EXCEPTION 'Esta quitação não possui horas ativas para pagamento.'; END IF;
 UPDATE public.escala_trabalho_quitacoes_he SET status=p_status,data_pagamento=p_data,estorno_justificativa=CASE WHEN p_status='estornado' THEN p_justificativa ELSE p_justificativa END WHERE id=q.id;
 IF p_status='estornado' THEN UPDATE public.escala_trabalho_baixas SET status='estornado',estorno_justificativa=p_justificativa WHERE quitacao_id=q.id AND status='ativo'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_atualizar_pagamento(uuid,text,text,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_atualizar_pagamento(uuid,text,text,date,text) TO authenticated;

COMMENT ON TABLE public.escala_trabalho_alocacoes IS 'Snapshots capturados na alocação e preservados em transferências no mesmo dia. Escalar ou confirmar presença não lança horas.';
COMMENT ON TABLE public.escala_trabalho_baixas IS 'Consumo parcial da origem. Pagamentos pendentes reservam minutos, impedindo compensação ou pagamento duplicados.';
COMMENT ON TABLE public.escala_trabalho_horas IS 'Horas exclusivamente manuais, em minutos inteiros; sem VB, premiação, divisor salarial ou integração de créditos em dias de férias/folgas.';