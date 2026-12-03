CREATE TABLE public.ferias_antecipacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), colaborador_id uuid NOT NULL REFERENCES public.ferias_colaboradores(id), data_inicio date NOT NULL, data_fim date NOT NULL, periodo_inicio date NOT NULL, periodo_fim date NOT NULL, dias integer NOT NULL, justificativa text NOT NULL, status text NOT NULL DEFAULT 'ativo', estorno_justificativa text, created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE ON public.ferias_antecipacoes TO authenticated;
GRANT ALL ON public.ferias_antecipacoes TO service_role;
ALTER TABLE public.ferias_antecipacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY antecipacoes_view ON public.ferias_antecipacoes FOR SELECT TO authenticated USING(public.can_view_system(auth.uid(),'ferias'));
CREATE POLICY antecipacoes_insert ON public.ferias_antecipacoes FOR INSERT TO authenticated WITH CHECK(public.can_edit_system(auth.uid(),'ferias'));
CREATE POLICY antecipacoes_update ON public.ferias_antecipacoes FOR UPDATE TO authenticated USING(public.can_edit_system(auth.uid(),'ferias')) WITH CHECK(public.can_edit_system(auth.uid(),'ferias'));
CREATE INDEX ON public.ferias_antecipacoes(colaborador_id,periodo_inicio);
CREATE TABLE public.ferias_retornos_antecipados (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ferias_id uuid NOT NULL REFERENCES public.ferias_ferias(id), credito_id uuid NOT NULL REFERENCES public.ferias_folgas_creditos(id), gozo_id uuid REFERENCES public.ferias_gozo_periodos(id), campo text NOT NULL, fim_anterior date NOT NULL, fim_novo date NOT NULL, dias integer NOT NULL, justificativa text NOT NULL, status text NOT NULL DEFAULT 'ativo', created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ferias_retornos_antecipados TO authenticated;
GRANT ALL ON public.ferias_retornos_antecipados TO service_role;
ALTER TABLE public.ferias_retornos_antecipados ENABLE ROW LEVEL SECURITY;
CREATE POLICY retornos_view ON public.ferias_retornos_antecipados FOR SELECT TO authenticated USING(public.can_view_system(auth.uid(),'ferias'));
CREATE INDEX ON public.ferias_retornos_antecipados(ferias_id);
CREATE INDEX ON public.ferias_retornos_antecipados(credito_id);
CREATE INDEX ON public.ferias_retornos_antecipados(gozo_id);
CREATE OR REPLACE FUNCTION public.ferias_antecipacoes_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE adm date; inicio date; fim date;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.colaborador_id::text,0));
 SELECT data_admissao INTO adm FROM public.ferias_colaboradores WHERE id=NEW.colaborador_id;
 IF NEW.status NOT IN ('ativo','estornado') OR btrim(NEW.justificativa)='' THEN RAISE EXCEPTION 'Informe uma justificativa e situação válidas.'; END IF;
 IF TG_OP='UPDATE' AND OLD.status='estornado' THEN RAISE EXCEPTION 'Uma antecipação estornada não pode ser reutilizada. Faça um novo lançamento.'; END IF;
 IF TG_OP='UPDATE' AND (NEW.colaborador_id<>OLD.colaborador_id OR NEW.periodo_inicio<>OLD.periodo_inicio) THEN RAISE EXCEPTION 'Para trocar colaborador ou período aquisitivo, estorne e faça um novo lançamento.'; END IF;
 IF NEW.status='estornado' AND coalesce(btrim(NEW.estorno_justificativa),'')='' THEN RAISE EXCEPTION 'Informe a justificativa do estorno.'; END IF;
 IF NEW.data_fim<NEW.data_inicio OR NEW.data_inicio<adm THEN RAISE EXCEPTION 'As datas de gozo devem ser válidas e posteriores à admissão.'; END IF;
 inicio:=adm;
 WHILE inicio<NEW.periodo_inicio LOOP inicio:=(inicio+interval '1 year')::date; END LOOP;
 fim:=(inicio+interval '1 year')::date;
 IF inicio<>NEW.periodo_inicio OR NEW.periodo_fim<>fim OR NEW.data_inicio<inicio OR NEW.data_fim>=fim THEN RAISE EXCEPTION 'Escolha o período aquisitivo ainda em formação nas datas de gozo; o gozo deve terminar antes de sua conclusão.'; END IF;
 NEW.dias:=NEW.data_fim-NEW.data_inicio+1;
 IF NEW.dias>30 THEN RAISE EXCEPTION 'A antecipação não pode ultrapassar 30 dias.'; END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ferias_antecipacoes_validar() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER antecipacoes_validar BEFORE INSERT OR UPDATE ON public.ferias_antecipacoes FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_validar();
CREATE OR REPLACE FUNCTION public.ferias_validar_saldo_antecipado() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; p record; usado integer; outros integer; f record; goz integer;
BEGIN
 IF TG_TABLE_NAME='ferias_gozo_periodos' THEN SELECT colaborador_id INTO cid FROM public.ferias_ferias WHERE id=coalesce(NEW.ferias_id,OLD.ferias_id); ELSE cid:=coalesce(NEW.colaborador_id,OLD.colaborador_id); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(cid::text,0));
 FOR p IN SELECT periodo_inicio,sum(dias)::int AS dias FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status='ativo' GROUP BY periodo_inicio LOOP
 usado:=p.dias;
 FOR f IN SELECT * FROM public.ferias_ferias WHERE colaborador_id=cid AND status<>'cancelada' AND periodo_aquisitivo_inicio=p.periodo_inicio LOOP
 SELECT sum(data_fim-data_inicio+1)::int INTO goz FROM public.ferias_gozo_periodos WHERE ferias_id=f.id AND tipo<>'venda';
 IF goz IS NULL THEN
 IF f.gozo_diferente THEN goz:=coalesce(f.gozo_quinzena1_fim-f.gozo_quinzena1_inicio+1, f.quinzena1_fim-f.quinzena1_inicio+1,0)+CASE WHEN f.q2_cancelado THEN 0 ELSE coalesce(f.gozo_quinzena2_fim-f.gozo_quinzena2_inicio+1,f.quinzena2_fim-f.quinzena2_inicio+1,0) END;
 ELSE goz:=coalesce(f.quinzena1_fim-f.quinzena1_inicio+1,0)+CASE WHEN f.q2_cancelado THEN 0 ELSE coalesce(f.quinzena2_fim-f.quinzena2_inicio+1,0) END-coalesce(f.dias_vendidos,0); END IF;
 END IF;
 usado:=usado+greatest(goz,0)+coalesce(f.dias_vendidos,0);
 END LOOP;
 SELECT coalesce(sum(dias_quitados),0)::int INTO outros FROM public.ferias_periodos_quitados WHERE colaborador_id=cid AND periodo_inicio=p.periodo_inicio;
 IF usado+outros>30 THEN RAISE EXCEPTION 'Saldo insuficiente: % dias antecipados e % dias de gozo, venda ou quitação ultrapassam 30 dias. Ajuste o gozo interno; os dias antecipados não podem ser utilizados novamente.', p.dias,usado+outros-p.dias; END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ferias_validar_saldo_antecipado() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER antecipacoes_saldo AFTER INSERT OR UPDATE ON public.ferias_antecipacoes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_validar_saldo_antecipado();
CREATE CONSTRAINT TRIGGER ferias_saldo_antecipado AFTER INSERT OR UPDATE OR DELETE ON public.ferias_ferias DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_validar_saldo_antecipado();
CREATE CONSTRAINT TRIGGER gozo_saldo_antecipado AFTER INSERT OR UPDATE OR DELETE ON public.ferias_gozo_periodos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_validar_saldo_antecipado();
CREATE CONSTRAINT TRIGGER quitacoes_saldo_antecipado AFTER INSERT OR UPDATE OR DELETE ON public.ferias_periodos_quitados DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_validar_saldo_antecipado();
CREATE OR REPLACE FUNCTION public.ferias_antecipacoes_conflitos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; a record;
BEGIN
 IF TG_TABLE_NAME='ferias_gozo_periodos' THEN SELECT colaborador_id INTO cid FROM public.ferias_ferias WHERE id=coalesce(NEW.ferias_id,OLD.ferias_id); ELSE cid:=coalesce(NEW.colaborador_id,OLD.colaborador_id); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(cid::text,0));
 FOR a IN SELECT * FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status='ativo' LOOP
 IF EXISTS(SELECT 1 FROM public.ferias_antecipacoes x WHERE x.colaborador_id=cid AND x.status='ativo' AND x.id<>a.id AND x.data_inicio<=a.data_fim AND x.data_fim>=a.data_inicio) OR EXISTS(SELECT 1 FROM public.ferias_afastamentos x WHERE x.colaborador_id=cid AND x.data_inicio<=a.data_fim AND x.data_fim>=a.data_inicio) THEN RAISE EXCEPTION 'O gozo antecipado conflita com outra antecipação ou afastamento.'; END IF;
 IF EXISTS(SELECT 1 FROM public.ferias_ferias f WHERE f.colaborador_id=cid AND f.status<>'cancelada' AND (EXISTS(SELECT 1 FROM public.ferias_gozo_periodos g WHERE g.ferias_id=f.id AND g.tipo<>'venda' AND g.data_inicio<=a.data_fim AND g.data_fim>=a.data_inicio) OR (NOT EXISTS(SELECT 1 FROM public.ferias_gozo_periodos g WHERE g.ferias_id=f.id AND g.tipo<>'venda') AND ((coalesce(f.gozo_quinzena1_inicio,f.quinzena1_inicio)<=a.data_fim AND coalesce(f.gozo_quinzena1_fim,f.quinzena1_fim)>=a.data_inicio) OR (NOT f.q2_cancelado AND coalesce(f.gozo_quinzena2_inicio,f.quinzena2_inicio)<=a.data_fim AND coalesce(f.gozo_quinzena2_fim,f.quinzena2_fim)>=a.data_inicio))))) THEN RAISE EXCEPTION 'O gozo antecipado conflita com férias já cadastradas.'; END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ferias_antecipacoes_conflitos() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER antecipacoes_conflitos AFTER INSERT OR UPDATE ON public.ferias_antecipacoes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_conflitos();
CREATE CONSTRAINT TRIGGER ferias_antecipacoes_conflitos AFTER INSERT OR UPDATE ON public.ferias_ferias DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_conflitos();
CREATE CONSTRAINT TRIGGER gozo_antecipacoes_conflitos AFTER INSERT OR UPDATE ON public.ferias_gozo_periodos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_conflitos();
CREATE CONSTRAINT TRIGGER afastamentos_antecipacoes_conflitos AFTER INSERT OR UPDATE ON public.ferias_afastamentos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ferias_antecipacoes_conflitos();
CREATE TRIGGER antecipacoes_audit AFTER INSERT OR UPDATE ON public.ferias_antecipacoes FOR EACH ROW EXECUTE FUNCTION public.audit_module_changes();
CREATE TRIGGER retornos_audit AFTER INSERT OR UPDATE ON public.ferias_retornos_antecipados FOR EACH ROW EXECUTE FUNCTION public.audit_module_changes();
CREATE OR REPLACE FUNCTION public.ferias_retorno_previa(p_ferias_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f public.ferias_ferias; g public.ferias_gozo_periodos; ini date; fim date; campo text; hoje date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF NOT public.can_view_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Sem permissão para consultar férias.'; END IF;
 SELECT * INTO f FROM public.ferias_ferias WHERE id=p_ferias_id;
 IF f.id IS NULL OR f.status IN ('cancelada','concluida') THEN RAISE EXCEPTION 'Férias indisponíveis para antecipar retorno.'; END IF;
 SELECT * INTO g FROM public.ferias_gozo_periodos WHERE ferias_id=f.id AND tipo<>'venda' AND data_fim>=hoje ORDER BY data_fim DESC LIMIT 1;
 IF g.id IS NOT NULL THEN ini:=g.data_inicio;fim:=g.data_fim;campo:='gozo_periodo';
 ELSIF NOT f.q2_cancelado AND coalesce(f.gozo_quinzena2_fim,f.quinzena2_fim)>=hoje THEN ini:=coalesce(f.gozo_quinzena2_inicio,f.quinzena2_inicio);fim:=coalesce(f.gozo_quinzena2_fim,f.quinzena2_fim);campo:='gozo_quinzena2_fim';
 ELSE ini:=coalesce(f.gozo_quinzena1_inicio,f.quinzena1_inicio);fim:=coalesce(f.gozo_quinzena1_fim,f.quinzena1_fim);campo:='gozo_quinzena1_fim'; END IF;
 RETURN jsonb_build_object('inicio',ini,'fim',fim,'campo',campo,'gozo_id',g.id,'maximo',greatest(0,fim-greatest(ini,hoje-1)));
END $$;
REVOKE ALL ON FUNCTION public.ferias_retorno_previa(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ferias_retorno_previa(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.ferias_antecipar_retorno(p_ferias_id uuid,p_dias integer,p_justificativa text,p_fim_esperado date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f public.ferias_ferias; prev jsonb; fim date; novo date; credito uuid; retorno uuid; gid uuid;
BEGIN
 IF NOT public.can_edit_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Sem permissão para editar férias.'; END IF;
 SELECT * INTO f FROM public.ferias_ferias WHERE id=p_ferias_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(f.colaborador_id::text,0));
 prev:=public.ferias_retorno_previa(p_ferias_id); fim:=(prev->>'fim')::date; gid:=(prev->>'gozo_id')::uuid;
 IF fim IS DISTINCT FROM p_fim_esperado THEN RAISE EXCEPTION 'As férias foram alteradas por outro usuário. Reabra e confira as datas.'; END IF;
 IF p_dias IS NULL OR p_dias<1 OR p_dias>(prev->>'maximo')::integer OR coalesce(btrim(p_justificativa),'')='' THEN RAISE EXCEPTION 'Informe dias disponíveis e justificativa. Não é permitido antecipar dias já gozados ou remover todo o período.'; END IF;
 novo:=fim-p_dias;
 INSERT INTO public.ferias_folgas_creditos(colaborador_id,tipo,origem_data,dias,justificativa,status,created_by) VALUES(f.colaborador_id,'ferias',fim,p_dias,btrim(p_justificativa),'disponivel',auth.uid()) RETURNING id INTO credito;
 IF gid IS NOT NULL THEN UPDATE public.ferias_gozo_periodos SET data_fim=novo,dias=novo-data_inicio+1 WHERE id=gid;
 ELSE UPDATE public.ferias_ferias SET gozo_diferente=true,gozo_quinzena1_inicio=coalesce(gozo_quinzena1_inicio,quinzena1_inicio),gozo_quinzena1_fim=CASE WHEN prev->>'campo'='gozo_quinzena1_fim' THEN novo ELSE coalesce(gozo_quinzena1_fim,quinzena1_fim) END,gozo_quinzena2_inicio=coalesce(gozo_quinzena2_inicio,quinzena2_inicio),gozo_quinzena2_fim=CASE WHEN prev->>'campo'='gozo_quinzena2_fim' THEN novo ELSE coalesce(gozo_quinzena2_fim,quinzena2_fim) END WHERE id=f.id; END IF;
 INSERT INTO public.ferias_retornos_antecipados(ferias_id,credito_id,gozo_id,campo,fim_anterior,fim_novo,dias,justificativa,created_by) VALUES(f.id,credito,gid,prev->>'campo',fim,novo,p_dias,btrim(p_justificativa),auth.uid()) RETURNING id INTO retorno;
 RETURN retorno;
END $$;
REVOKE ALL ON FUNCTION public.ferias_antecipar_retorno(uuid,integer,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ferias_antecipar_retorno(uuid,integer,text,date) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.ferias_desfazer_retorno(p_id uuid,p_justificativa text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.ferias_retornos_antecipados; f public.ferias_ferias; c public.ferias_folgas_creditos; atual date;
BEGIN
 IF NOT public.can_edit_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Sem permissão para editar férias.'; END IF;
 IF coalesce(btrim(p_justificativa),'')='' THEN RAISE EXCEPTION 'Informe a justificativa do desfazimento.'; END IF;
 SELECT * INTO r FROM public.ferias_retornos_antecipados WHERE id=p_id FOR UPDATE;
 IF r.id IS NULL OR r.status<>'ativo' THEN RAISE EXCEPTION 'Retorno já desfeito ou inexistente.'; END IF;
 SELECT * INTO f FROM public.ferias_ferias WHERE id=r.ferias_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(f.colaborador_id::text,0));
 SELECT * INTO c FROM public.ferias_folgas_creditos WHERE id=r.credito_id FOR UPDATE;
 IF c.status IS DISTINCT FROM 'disponivel' OR c.dias<>r.dias THEN RAISE EXCEPTION 'O crédito já foi utilizado, pago ou alterado. Desfaça os movimentos dependentes primeiro.'; END IF;
 IF r.gozo_id IS NOT NULL THEN SELECT data_fim INTO atual FROM public.ferias_gozo_periodos WHERE id=r.gozo_id FOR UPDATE;
 ELSIF r.campo='gozo_quinzena1_fim' THEN atual:=f.gozo_quinzena1_fim; ELSE atual:=f.gozo_quinzena2_fim; END IF;
 IF atual IS DISTINCT FROM r.fim_novo THEN RAISE EXCEPTION 'Há alterações posteriores nas férias. Desfaça-as primeiro.'; END IF;
 IF r.gozo_id IS NOT NULL THEN UPDATE public.ferias_gozo_periodos SET data_fim=r.fim_anterior,dias=r.fim_anterior-data_inicio+1 WHERE id=r.gozo_id;
 ELSE UPDATE public.ferias_ferias SET gozo_quinzena1_fim=CASE WHEN r.campo='gozo_quinzena1_fim' THEN r.fim_anterior ELSE gozo_quinzena1_fim END,gozo_quinzena2_fim=CASE WHEN r.campo='gozo_quinzena2_fim' THEN r.fim_anterior ELSE gozo_quinzena2_fim END WHERE id=f.id; END IF;
 UPDATE public.ferias_folgas_creditos SET status='estornado',utilizado_referencia=btrim(p_justificativa) WHERE id=c.id;
 UPDATE public.ferias_retornos_antecipados SET status='estornado',updated_at=now() WHERE id=r.id;
END $$;
REVOKE ALL ON FUNCTION public.ferias_desfazer_retorno(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ferias_desfazer_retorno(uuid,text) TO authenticated,service_role;