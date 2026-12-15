ALTER TABLE public.escala_trabalho_quitacoes_he ADD COLUMN tarifa_excepcional boolean NOT NULL DEFAULT false, ADD COLUMN justificativa_tarifa text;
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('escala_trabalho_privado.escala_trabalho_preparar_he(uuid,uuid,date,date,jsonb,text)'::regprocedure) INTO d;
 d:=replace(d,'tarifa numeric; cargo_nome text;','tarifa numeric; cargo_nome text; excepcional boolean; motivo_tarifa text;');
 d:=replace(d,'SELECT * INTO anterior FROM public.escala_trabalho_quitacoes_he WHERE chave_operacao=p_chave;',
 'excepcional:=coalesce((p_itens->0->>''tarifa_excepcional'')::boolean,false); motivo_tarifa:=nullif(btrim(p_itens->0->>''justificativa_tarifa''),'''');
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_itens) x WHERE coalesce((x->>''tarifa_excepcional'')::boolean,false) IS DISTINCT FROM excepcional OR nullif(btrim(x->>''justificativa_tarifa''),'''') IS DISTINCT FROM motivo_tarifa) THEN RAISE EXCEPTION ''A exceção deve ser a mesma para todos os itens desta operação.''; END IF;
 IF excepcional AND coalesce(length(motivo_tarifa),0)<5 THEN RAISE EXCEPTION ''Justifique o valor excepcional (mínimo 5 caracteres).''; END IF;
 SELECT * INTO anterior FROM public.escala_trabalho_quitacoes_he WHERE chave_operacao=p_chave;');
 d:=replace(d,'IF (anterior.colaborador_id,anterior.competencia,','IF anterior.tarifa_excepcional IS DISTINCT FROM excepcional OR anterior.justificativa_tarifa IS DISTINCT FROM motivo_tarifa OR (anterior.colaborador_id,anterior.competencia,');
 d:=replace(d,'IF tarifa IS NOT NULL AND EXISTS','IF NOT excepcional AND tarifa IS NOT NULL AND EXISTS');
 d:=replace(d,'IF tarifa IS NULL AND length(btrim(coalesce(p_justificativa,'''')))<5 THEN RAISE EXCEPTION ''Sem tarifa no cargo: informe o valor excepcional e justifique (mínimo 5 caracteres).''; END IF;',
 'IF tarifa IS NULL AND NOT excepcional THEN RAISE EXCEPTION ''Cadastre a tarifa no cargo ou escolha valor excepcional para esta operação.''; END IF;');
 d:=replace(d,'justificativa,cargo_nome_snapshot) VALUES(p_chave,p_colaborador,p_competencia,p_dia,p_justificativa,cargo_nome)','justificativa,cargo_nome_snapshot,tarifa_excepcional,justificativa_tarifa) VALUES(p_chave,p_colaborador,p_competencia,p_dia,p_justificativa,cargo_nome,excepcional,motivo_tarifa)');
 EXECUTE d;
END $$;