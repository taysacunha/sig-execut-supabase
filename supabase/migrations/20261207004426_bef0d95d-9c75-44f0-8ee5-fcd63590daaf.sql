DO $corrigir$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef('escala_trabalho_privado.confirmar_presenca(uuid,jsonb,text)'::regprocedure) INTO def;
 def:=replace(def,E'\nDECLARE',E'\n#variable_conflict use_column\nDECLARE');
 IF position('#variable_conflict use_column' IN def)=0 THEN RAISE EXCEPTION 'Não foi possível configurar a validação de presença.'; END IF;
 EXECUTE def;
 SELECT pg_get_functiondef('escala_trabalho_privado.desfazer_presenca(uuid[],text)'::regprocedure) INTO def;
 def:=replace(def,E'\nDECLARE',E'\n#variable_conflict use_column\nDECLARE');
 IF position('#variable_conflict use_column' IN def)=0 THEN RAISE EXCEPTION 'Não foi possível configurar o desfazimento de presença.'; END IF;
 EXECUTE def;
END $corrigir$;