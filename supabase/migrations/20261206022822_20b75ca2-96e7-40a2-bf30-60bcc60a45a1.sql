DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['escala_trabalho_grupos','escala_trabalho_grupo_membros','escala_trabalho_sabados','escala_trabalho_grupos_dia','escala_trabalho_lotes','escala_trabalho_horas','escala_trabalho_alocacoes','escala_trabalho_quitacoes_he','escala_trabalho_baixas','escala_trabalho_auditoria'] LOOP
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated',t);
  EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role',t);
 END LOOP;
END $$;
GRANT INSERT,UPDATE,DELETE ON public.escala_trabalho_grupos,public.escala_trabalho_grupo_membros TO authenticated;
GRANT INSERT,UPDATE ON public.escala_trabalho_sabados TO authenticated;

DO $$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef('escala_trabalho_privado.escala_trabalho_estornar_horas(uuid[],text)'::regprocedure) INTO def;
 def:=replace(def,'FOR c IN SELECT DISTINCT colaborador_id','PERFORM 1 FROM public.escala_trabalho_lotes WHERE id IN (SELECT lote_id FROM public.escala_trabalho_horas WHERE id=ANY(p_origens)) ORDER BY id FOR UPDATE; FOR c IN SELECT DISTINCT colaborador_id');
 EXECUTE def;
END $$;

CREATE FUNCTION escala_trabalho_privado.saldo_detalhado(p_colaborador uuid,p_dia date DEFAULT CURRENT_DATE)
RETURNS TABLE(debito_minutos bigint,credito_disponivel_minutos bigint,he_reservada_minutos bigint,saldo_total_minutos bigint,valor_pendente numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; r bigint; v numeric;
BEGIN
 SELECT * INTO s FROM escala_trabalho_privado.escala_trabalho_saldo(p_colaborador,p_dia);
 SELECT coalesce(sum(b.minutos),0),coalesce(sum(b.valor_total),0) INTO r,v
 FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_quitacoes_he q ON q.id=b.quitacao_id
 JOIN public.escala_trabalho_horas h ON h.id=b.origem_id
 WHERE q.colaborador_id=p_colaborador AND q.status='pendente' AND b.status='ativo' AND h.status='ativo' AND b.dia<=p_dia AND h.dia<=p_dia;
 RETURN QUERY SELECT s.debito_minutos,s.credito_minutos,r,s.credito_minutos+r-s.debito_minutos,v;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.saldo_detalhado(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.saldo_detalhado(uuid,date) TO authenticated;
CREATE FUNCTION public.escala_trabalho_saldo_detalhado(p_colaborador uuid,p_dia date DEFAULT CURRENT_DATE)
RETURNS TABLE(debito_minutos bigint,credito_disponivel_minutos bigint,he_reservada_minutos bigint,saldo_total_minutos bigint,valor_pendente numeric)
LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT * FROM escala_trabalho_privado.saldo_detalhado(p_colaborador,p_dia) $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_saldo_detalhado(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_saldo_detalhado(uuid,date) TO authenticated;
ALTER TABLE public.escala_trabalho_alocacoes ADD COLUMN he_reservada_snapshot_minutos integer NOT NULL DEFAULT 0 CHECK(he_reservada_snapshot_minutos>=0);
ALTER TABLE public.escala_trabalho_alocacoes ADD COLUMN saldo_total_snapshot_minutos integer GENERATED ALWAYS AS (credito_snapshot_minutos+he_reservada_snapshot_minutos-debito_snapshot_minutos) STORED;
DO $$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef('public.escala_trabalho_alocacao_validar()'::regprocedure) INTO def;
 def:=replace(def,'''grupo_dia_id'',''saldo_snapshot_minutos''','''grupo_dia_id'',''saldo_snapshot_minutos'',''saldo_total_snapshot_minutos''');
 def:=replace(def,'SELECT * INTO saldo FROM escala_trabalho_privado.escala_trabalho_saldo(c.id,s.dia);','SELECT * INTO saldo FROM escala_trabalho_privado.saldo_detalhado(c.id,s.dia);');
 def:=replace(def,'NEW.credito_snapshot_minutos:=saldo.credito_minutos;','NEW.credito_snapshot_minutos:=saldo.credito_disponivel_minutos; NEW.he_reservada_snapshot_minutos:=saldo.he_reservada_minutos;');
 EXECUTE def;
END $$;
COMMENT ON COLUMN public.escala_trabalho_alocacoes.saldo_snapshot_minutos IS 'Saldo disponível líquido: não inclui horas reservadas para pagamento.';
COMMENT ON COLUMN public.escala_trabalho_alocacoes.saldo_total_snapshot_minutos IS 'Saldo total histórico incluindo créditos ainda pendentes de pagamento; a reserva não pode ser gasta novamente.';