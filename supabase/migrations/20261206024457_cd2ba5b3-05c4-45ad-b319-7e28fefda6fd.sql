CREATE FUNCTION escala_trabalho_privado.salvar_grupo(p_id uuid,p_nome text,p_descricao text,p_ativo boolean,p_membros jsonb,p_updated_at timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_anterior public.escala_trabalho_grupos; v_total integer;
BEGIN
 PERFORM public.escala_trabalho_exigir_edicao();
 IF p_nome IS NULL OR length(btrim(p_nome))=0 THEN RAISE EXCEPTION 'Informe o nome do grupo.'; END IF;
 IF p_ativo IS NULL THEN RAISE EXCEPTION 'Informe a situação do grupo.'; END IF;
 IF p_membros IS NULL OR jsonb_typeof(p_membros)<>'array' THEN RAISE EXCEPTION 'Informe a lista de integrantes.'; END IF;
 IF p_id IS NOT NULL THEN
  SELECT * INTO v_anterior FROM public.escala_trabalho_grupos WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grupo não encontrado. Atualize a lista.'; END IF;
  IF p_updated_at IS NULL OR v_anterior.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'Este grupo foi alterado por outro usuário. Atualize a lista antes de salvar.'; END IF;
 END IF;
 SELECT count(*) INTO v_total FROM jsonb_array_elements(p_membros);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_membros) m WHERE jsonb_typeof(m)<>'object' OR coalesce(m->>'colaborador_id','')='' OR jsonb_typeof(m->'is_lider') IS DISTINCT FROM 'boolean') THEN RAISE EXCEPTION 'Cada integrante deve ter colaborador e indicação de liderança válidos.'; END IF;
 IF v_total<>(SELECT count(DISTINCT (m->>'colaborador_id')::uuid) FROM jsonb_array_elements(p_membros) m) THEN RAISE EXCEPTION 'Um colaborador não pode aparecer duas vezes no mesmo grupo.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_membros) m LEFT JOIN public.ferias_colaboradores c ON c.id=(m->>'colaborador_id')::uuid WHERE c.id IS NULL OR (c.status<>'ativo' AND NOT EXISTS(SELECT 1 FROM public.escala_trabalho_grupo_membros gm WHERE gm.grupo_id=p_id AND gm.colaborador_id=c.id))) THEN RAISE EXCEPTION 'Selecione apenas colaboradores ativos. Integrantes antigos inativos podem ser mantidos ou removidos.'; END IF;
 BEGIN
  IF p_id IS NULL THEN
   INSERT INTO public.escala_trabalho_grupos(nome,descricao,ativo) VALUES(btrim(p_nome),nullif(btrim(p_descricao),''),p_ativo) RETURNING id INTO v_id;
  ELSE
   v_id:=p_id;
   UPDATE public.escala_trabalho_grupos SET nome=btrim(p_nome),descricao=nullif(btrim(p_descricao),''),ativo=p_ativo,updated_at=clock_timestamp() WHERE id=v_id;
  END IF;
 EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Já existe um grupo ativo com esse nome.'; END;
 DELETE FROM public.escala_trabalho_grupo_membros WHERE grupo_id=v_id AND colaborador_id NOT IN(SELECT (m->>'colaborador_id')::uuid FROM jsonb_array_elements(p_membros) m);
 INSERT INTO public.escala_trabalho_grupo_membros(grupo_id,colaborador_id,is_lider)
 SELECT v_id,(m->>'colaborador_id')::uuid,(m->>'is_lider')::boolean FROM jsonb_array_elements(p_membros) m
 ON CONFLICT(grupo_id,colaborador_id) DO UPDATE SET is_lider=EXCLUDED.is_lider,updated_at=clock_timestamp() WHERE public.escala_trabalho_grupo_membros.is_lider IS DISTINCT FROM EXCLUDED.is_lider;
 RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.salvar_grupo(uuid,text,text,boolean,jsonb,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.salvar_grupo(uuid,text,text,boolean,jsonb,timestamptz) TO authenticated;
CREATE FUNCTION public.escala_trabalho_salvar_grupo(p_id uuid,p_nome text,p_descricao text,p_ativo boolean,p_membros jsonb,p_updated_at timestamptz) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT escala_trabalho_privado.salvar_grupo(p_id,p_nome,p_descricao,p_ativo,p_membros,p_updated_at) $$;
REVOKE ALL ON FUNCTION public.escala_trabalho_salvar_grupo(uuid,text,text,boolean,jsonb,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_salvar_grupo(uuid,text,text,boolean,jsonb,timestamptz) TO authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.escala_trabalho_grupos,public.escala_trabalho_grupo_membros FROM authenticated;