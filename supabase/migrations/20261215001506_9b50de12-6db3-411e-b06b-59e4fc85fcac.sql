ALTER TABLE public.ferias_cargos ADD COLUMN valor_hora_extra numeric(12,2) CHECK (valor_hora_extra > 0);
ALTER TABLE public.escala_trabalho_alocacoes ADD COLUMN horarios_realizados jsonb;
ALTER TABLE public.escala_trabalho_quitacoes_he ADD COLUMN cargo_nome_snapshot text;
CREATE FUNCTION escala_trabalho_privado.minutos_turnos(p_turnos jsonb) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE t jsonb; entrada time; saida time; fim_anterior time; total integer:=0;
BEGIN
 IF jsonb_typeof(p_turnos) IS DISTINCT FROM 'array' OR jsonb_array_length(p_turnos) NOT BETWEEN 1 AND 2 THEN RAISE EXCEPTION 'Informe entrada e saída da manhã e/ou tarde.'; END IF;
 IF (SELECT count(DISTINCT x->>'turno') FROM jsonb_array_elements(p_turnos) x)<>jsonb_array_length(p_turnos) THEN RAISE EXCEPTION 'Não repita o mesmo turno.'; END IF;
 FOR t IN SELECT x FROM jsonb_array_elements(p_turnos) x ORDER BY x->>'entrada' LOOP
  IF t->>'turno' NOT IN ('manha','tarde') OR t->>'turno' IS NULL OR coalesce(t->>'entrada','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' OR coalesce(t->>'saida','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Horário ou turno inválido.'; END IF;
  entrada:=(t->>'entrada')::time; saida:=(t->>'saida')::time;
  IF saida<=entrada OR (fim_anterior IS NOT NULL AND entrada<fim_anterior) THEN RAISE EXCEPTION 'A saída precisa ser após a entrada e os turnos não podem se sobrepor.'; END IF;
  total:=total+extract(epoch from (saida-entrada))::integer/60; fim_anterior:=saida;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.minutos_turnos(jsonb) FROM PUBLIC,anon;
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('escala_trabalho_privado.confirmar_presenca(uuid,jsonb,text)'::regprocedure) INTO d;
 IF position('aplicar:=coalesce((item->>''aplicar_sugestao'')::boolean,false);' in d)=0 THEN RAISE EXCEPTION 'Definição da presença inesperada'; END IF;
 d:=replace(d,'aplicar:=coalesce((item->>''aplicar_sugestao'')::boolean,false);','aplicar:=item->>''presenca''=''presente'';');
 d:=replace(d,'minutos:=(item->>''minutos_trabalhados'')::integer;','minutos:=CASE WHEN item ? ''horarios'' THEN escala_trabalho_privado.minutos_turnos(item->''horarios'') ELSE (item->>''minutos_trabalhados'')::integer END;');
 d:=replace(d,'presenca=item->>''presenca'',minutos_trabalhados=minutos,','presenca=item->>''presenca'',horarios_realizados=CASE WHEN item->>''presenca''=''presente'' THEN item->''horarios'' ELSE NULL END,minutos_trabalhados=minutos,');
 EXECUTE d;
 SELECT pg_get_functiondef('public.escala_trabalho_alocacao_validar()'::regprocedure) INTO d;
 d:=replace(d,'''minutos_trabalhados'',''presenca_confirmada_em''','''minutos_trabalhados'',''horarios_realizados'',''presenca_confirmada_em''');
 d:=replace(d,'(NEW.minutos_trabalhados,NEW.presenca_confirmada_em,NEW.presenca_confirmada_por) IS DISTINCT FROM (OLD.minutos_trabalhados,OLD.presenca_confirmada_em,OLD.presenca_confirmada_por)','(NEW.minutos_trabalhados,NEW.horarios_realizados,NEW.presenca_confirmada_em,NEW.presenca_confirmada_por) IS DISTINCT FROM (OLD.minutos_trabalhados,OLD.horarios_realizados,OLD.presenca_confirmada_em,OLD.presenca_confirmada_por)');
 EXECUTE d;
 SELECT pg_get_functiondef('escala_trabalho_privado.desfazer_presenca(uuid[],text)'::regprocedure) INTO d;
 d:=replace(d,'presenca=''pendente'',minutos_trabalhados=NULL,','presenca=''pendente'',horarios_realizados=NULL,minutos_trabalhados=NULL,'); EXECUTE d;
 SELECT pg_get_functiondef('escala_trabalho_privado.escala_trabalho_preparar_he(uuid,uuid,date,date,jsonb,text)'::regprocedure) INTO d;
 d:=replace(d,'anterior public.escala_trabalho_quitacoes_he;','anterior public.escala_trabalho_quitacoes_he; tarifa numeric; cargo_nome text;');
 d:=replace(d,'INSERT INTO public.escala_trabalho_quitacoes_he(chave_operacao,colaborador_id,competencia,dia,justificativa) VALUES(p_chave,p_colaborador,p_competencia,p_dia,p_justificativa)',
 'SELECT g.valor_hora_extra,g.nome INTO tarifa,cargo_nome FROM public.ferias_colaboradores c LEFT JOIN public.ferias_cargos g ON g.id=c.cargo_id WHERE c.id=p_colaborador FOR SHARE OF c;
 IF tarifa IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_itens) x WHERE (x->>''valor_hora'')::numeric IS DISTINCT FROM tarifa) THEN RAISE EXCEPTION ''A tarifa do cargo mudou ou diverge do valor informado. Atualize a tela e confira novamente.''; END IF;
 IF tarifa IS NULL AND length(btrim(coalesce(p_justificativa,'''')))<5 THEN RAISE EXCEPTION ''Sem tarifa no cargo: informe o valor excepcional e justifique (mínimo 5 caracteres).''; END IF;
 INSERT INTO public.escala_trabalho_quitacoes_he(chave_operacao,colaborador_id,competencia,dia,justificativa,cargo_nome_snapshot) VALUES(p_chave,p_colaborador,p_competencia,p_dia,p_justificativa,cargo_nome)');
 EXECUTE d;
END $$;
UPDATE public.dev_tracker_log SET legacy_key=NULL WHERE id='f073aa72-4b7e-4f3d-865d-380ff7268f60' AND source='lovable' AND legacy_key='escala-trabalho-horas-consolidadas-20261212';