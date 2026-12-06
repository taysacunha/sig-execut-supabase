-- Fixtures, permission context and audit events are reverted by the sentinel.
DO $tests$
DECLARE
 editor uuid; setor uuid; unidade uuid;
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
 grupo uuid; sabado uuid; gd uuid; alocacao uuid; atualizado timestamptz; antigo timestamptz;
 lista jsonb; falhou boolean; nome text:='Teste grupos '||gen_random_uuid()::text;
BEGIN
 BEGIN
  SELECT user_id INTO editor FROM public.system_access WHERE system_name='ferias' AND permission_type='view_edit' LIMIT 1;
  IF editor IS NULL THEN RAISE EXCEPTION 'É necessário um editor autorizado.'; END IF;
  SELECT id,unidade_id INTO setor,unidade FROM public.ferias_setores LIMIT 1;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',editor,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',editor::text,true);
  INSERT INTO public.ferias_colaboradores(id,nome,data_nascimento,data_admissao,setor_titular_id,unidade_id,status)
  VALUES(c1,'Teste grupo A','1990-01-01','2020-01-01',setor,unidade,'ativo'),(c2,'Teste grupo B','1990-01-01','2020-01-01',setor,unidade,'ativo'),(c3,'Teste grupo inativo','1990-01-01','2020-01-01',setor,unidade,'inativo');
  lista:=jsonb_build_array(jsonb_build_object('colaborador_id',c1,'is_lider',true),jsonb_build_object('colaborador_id',c2,'is_lider',true));
  EXECUTE 'SET LOCAL ROLE authenticated';
  grupo:=public.escala_trabalho_salvar_grupo(NULL,nome,'Modelo original',true,lista,NULL);
  SELECT updated_at INTO antigo FROM public.escala_trabalho_grupos WHERE id=grupo;
  IF (SELECT count(*) FROM public.escala_trabalho_grupo_membros WHERE grupo_id=grupo AND is_lider)<>2 THEN RAISE EXCEPTION 'Dois líderes não foram salvos'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_salvar_grupo(NULL,upper(nome),'Duplicado',true,lista,NULL); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Nome duplicado foi aceito'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_salvar_grupo(grupo,'Não deve salvar','Duplicado',true,jsonb_build_array(lista->0,lista->0),antigo); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou OR (SELECT g.nome FROM public.escala_trabalho_grupos g WHERE g.id=grupo)<>nome THEN RAISE EXCEPTION 'Falha parcial ou integrante duplicado aceito'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_salvar_grupo(grupo,nome,'Inválido',true,jsonb_build_array(jsonb_build_object('colaborador_id',c3,'is_lider',false)),antigo); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Novo integrante inativo aceito'; END IF;
  falhou:=false;
  BEGIN UPDATE public.escala_trabalho_grupos SET nome='Gravação direta' WHERE id=grupo; EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Gravação direta sem RPC aceita'; END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.escala_trabalho_sabados(dia,unidade,hora_inicio,hora_fim) VALUES('2097-11-02','bessa','08:00','11:00') RETURNING id INTO sabado;
  INSERT INTO public.escala_trabalho_grupos_dia(grupo_id,sabado_id,dia,nome_snapshot) VALUES(grupo,sabado,'2097-11-02',nome) RETURNING id INTO gd;
  INSERT INTO public.escala_trabalho_alocacoes(sabado_id,colaborador_id,dia,grupo_dia_id) VALUES(sabado,c1,'2097-11-02',gd) RETURNING id INTO alocacao;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.escala_trabalho_salvar_grupo(grupo,nome||' alterado','Modelo novo',true,jsonb_build_array(jsonb_build_object('colaborador_id',c2,'is_lider',false)),antigo);
  SELECT updated_at INTO atualizado FROM public.escala_trabalho_grupos WHERE id=grupo;
  IF (SELECT count(*) FROM public.escala_trabalho_grupo_membros WHERE grupo_id=grupo)<>1 THEN RAISE EXCEPTION 'Remoção de integrante não aplicada'; END IF;
  IF (SELECT nome_snapshot FROM public.escala_trabalho_grupos_dia WHERE id=gd)<>nome OR (SELECT grupo_nome_snapshot FROM public.escala_trabalho_alocacoes WHERE id=alocacao)<>nome OR NOT (SELECT lider_snapshot FROM public.escala_trabalho_alocacoes WHERE id=alocacao) THEN RAISE EXCEPTION 'Edição alterou snapshots históricos'; END IF;
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_salvar_grupo(grupo,nome,'Desatualizado',true,lista,antigo); EXCEPTION WHEN raise_exception THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Edição concorrente sobrescreveu o modelo'; END IF;
  lista:=jsonb_build_array(jsonb_build_object('colaborador_id',c2,'is_lider',false));
  PERFORM public.escala_trabalho_salvar_grupo(grupo,nome,'Desativado',false,lista,atualizado);
  SELECT updated_at INTO atualizado FROM public.escala_trabalho_grupos WHERE id=grupo;
  IF (SELECT ativo FROM public.escala_trabalho_grupos WHERE id=grupo) THEN RAISE EXCEPTION 'Desativação falhou'; END IF;
  PERFORM public.escala_trabalho_salvar_grupo(grupo,nome,'Reativado',true,lista,atualizado);
  IF NOT (SELECT ativo FROM public.escala_trabalho_grupos WHERE id=grupo) THEN RAISE EXCEPTION 'Reativação falhou'; END IF;
  IF (SELECT count(*) FROM public.escala_trabalho_grupo_membros WHERE grupo_id=grupo)<>1 THEN RAISE EXCEPTION 'Reativação perdeu integrantes'; END IF;
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_horas WHERE colaborador_id IN(c1,c2,c3)) THEN RAISE EXCEPTION 'Gestão de grupo gerou horas automaticamente'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.escala_trabalho_auditoria WHERE registro_id=grupo) THEN RAISE EXCEPTION 'Auditoria não registrada'; END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  falhou:=false;
  BEGIN PERFORM public.escala_trabalho_salvar_grupo(grupo,nome,'Sem permissão',false,lista,atualizado); EXCEPTION WHEN insufficient_privilege THEN falhou:=true; END;
  IF NOT falhou THEN RAISE EXCEPTION 'Usuário sem permissão alterou modelo'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'GRUPOS_TESTES_OK_ROLLBACK' USING ERRCODE='Z0001';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
  RAISE NOTICE 'Grupos: integridade, liderança, edição, snapshots, desativação e permissões aprovados; fixtures revertidas.';
 END;
 IF EXISTS(SELECT 1 FROM public.ferias_colaboradores WHERE id IN(c1,c2,c3)) THEN RAISE EXCEPTION 'Fixtures persistiram'; END IF;
END $tests$;