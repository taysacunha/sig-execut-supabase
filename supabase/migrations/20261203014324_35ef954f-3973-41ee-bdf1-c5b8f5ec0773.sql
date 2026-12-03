CREATE OR REPLACE FUNCTION public.ferias_credito_retorno_proteger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ferias_retornos_antecipados WHERE credito_id=OLD.id) THEN
 IF NEW.dias<>OLD.dias OR NEW.colaborador_id<>OLD.colaborador_id OR NEW.tipo<>OLD.tipo THEN RAISE EXCEPTION 'Este crédito está vinculado a um retorno antecipado. Desfaça o retorno antes de alterar os dias.'; END IF;
 IF EXISTS(SELECT 1 FROM public.ferias_retornos_antecipados WHERE credito_id=OLD.id AND status='estornado') AND NEW.status<>'estornado' THEN RAISE EXCEPTION 'O retorno foi desfeito. Seu crédito não pode ser reativado.'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ferias_credito_retorno_proteger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER credito_retorno_proteger BEFORE UPDATE ON public.ferias_folgas_creditos FOR EACH ROW EXECUTE FUNCTION public.ferias_credito_retorno_proteger();
CREATE OR REPLACE FUNCTION public.ferias_usar_creditos(p_ids uuid[],p_acao text,p_inicio date,p_destino uuid,p_quinzena integer,p_dias_esperados integer) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE c public.ferias_folgas_creditos; f public.ferias_ferias; cid uuid; total integer:=0; n integer:=0; inicio date; fim date; destino uuid; referencia text; hoje date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF NOT public.can_edit_system(auth.uid(),'ferias') THEN RAISE EXCEPTION 'Sem permissão para utilizar créditos de férias.'; END IF;
 IF coalesce(array_length(p_ids,1),0)=0 THEN RAISE EXCEPTION 'Selecione créditos disponíveis.'; END IF;
 FOR c IN SELECT * FROM public.ferias_folgas_creditos WHERE id=ANY(p_ids) ORDER BY id FOR UPDATE LOOP
 IF c.tipo<>'ferias' OR c.status<>'disponivel' OR c.dias<=0 THEN RAISE EXCEPTION 'Crédito já utilizado, pago ou indisponível. Atualize a lista.'; END IF;
 IF cid IS NOT NULL AND cid<>c.colaborador_id THEN RAISE EXCEPTION 'Selecione créditos de um único colaborador.'; END IF;
 cid:=c.colaborador_id;total:=total+c.dias;n:=n+1;
 END LOOP;
 IF n<>array_length(p_ids,1) OR total<>p_dias_esperados THEN RAISE EXCEPTION 'Os créditos foram alterados. Reabra e confira a seleção.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(cid::text,0));
 IF p_acao='criar_novo' THEN
 IF p_inicio IS NULL THEN RAISE EXCEPTION 'Informe o início do gozo.'; END IF;
 inicio:=p_inicio;fim:=inicio+total-1;
 ELSE
 IF p_acao<>'estender' OR p_destino IS NULL OR p_quinzena NOT IN (1,2) THEN RAISE EXCEPTION 'Selecione a ação e o período de destino.'; END IF;
 SELECT * INTO f FROM public.ferias_ferias WHERE id=p_destino AND colaborador_id=cid FOR UPDATE;
 IF f.id IS NULL OR f.status='cancelada' OR f.gozo_flexivel THEN RAISE EXCEPTION 'Período inválido ou com gozo flexível. Crie um período independente para esses créditos.'; END IF;
 IF p_quinzena=2 AND (f.q2_cancelado OR f.quinzena2_inicio IS NULL) THEN RAISE EXCEPTION 'Segundo período indisponível.'; END IF;
 inicio:=CASE WHEN p_quinzena=1 THEN coalesce(f.gozo_quinzena1_fim,f.quinzena1_fim) ELSE coalesce(f.gozo_quinzena2_fim,f.quinzena2_fim) END+1;
 IF inicio<=hoje THEN RAISE EXCEPTION 'O período já terminou. Crie um gozo independente.'; END IF;
 fim:=inicio+total-1;
 END IF;
 IF EXISTS(SELECT 1 FROM public.ferias_afastamentos WHERE colaborador_id=cid AND data_inicio<=fim AND data_fim>=inicio) OR EXISTS(SELECT 1 FROM public.ferias_antecipacoes WHERE colaborador_id=cid AND status='ativo' AND data_inicio<=fim AND data_fim>=inicio) THEN RAISE EXCEPTION 'As datas conflitam com afastamento ou férias antecipadas.'; END IF;
 IF EXISTS(SELECT 1 FROM public.ferias_ferias x WHERE x.colaborador_id=cid AND x.id IS DISTINCT FROM p_destino AND x.status<>'cancelada' AND ((coalesce(x.gozo_quinzena1_inicio,x.quinzena1_inicio)<=fim AND coalesce(x.gozo_quinzena1_fim,x.quinzena1_fim)>=inicio) OR (NOT x.q2_cancelado AND coalesce(x.gozo_quinzena2_inicio,x.quinzena2_inicio)<=fim AND coalesce(x.gozo_quinzena2_fim,x.quinzena2_fim)>=inicio))) THEN RAISE EXCEPTION 'As datas conflitam com férias já cadastradas.'; END IF;
 IF p_acao='criar_novo' THEN
 INSERT INTO public.ferias_ferias(colaborador_id,quinzena1_inicio,quinzena1_fim,is_excecao,excecao_motivo,excecao_justificativa,origem,status) VALUES(cid,inicio,fim,true,'credito_ferias','Gozo de '||total||' dia(s) por créditos de férias','credito','aprovada') RETURNING id INTO destino;
 ELSE
 destino:=f.id;
 UPDATE public.ferias_ferias SET gozo_diferente=true,gozo_quinzena1_inicio=coalesce(gozo_quinzena1_inicio,quinzena1_inicio),gozo_quinzena1_fim=CASE WHEN p_quinzena=1 THEN fim ELSE coalesce(gozo_quinzena1_fim,quinzena1_fim) END,gozo_quinzena2_inicio=coalesce(gozo_quinzena2_inicio,quinzena2_inicio),gozo_quinzena2_fim=CASE WHEN p_quinzena=2 THEN fim ELSE coalesce(gozo_quinzena2_fim,quinzena2_fim) END,is_excecao=true,excecao_motivo='credito_ferias_extensao',excecao_justificativa=coalesce(nullif(excecao_justificativa,''),'Aplicação de crédito de férias') WHERE id=f.id;
 END IF;
 referencia:='Gozo por crédito: '||to_char(inicio,'DD/MM/YYYY')||' a '||to_char(fim,'DD/MM/YYYY')||'; férias '||destino;
 UPDATE public.ferias_folgas_creditos SET status='utilizado',utilizado_em=hoje,utilizado_referencia=referencia WHERE id=ANY(p_ids);
 RETURN destino;
END $$;
REVOKE ALL ON FUNCTION public.ferias_usar_creditos(uuid[],text,date,uuid,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ferias_usar_creditos(uuid[],text,date,uuid,integer,integer) TO authenticated,service_role;