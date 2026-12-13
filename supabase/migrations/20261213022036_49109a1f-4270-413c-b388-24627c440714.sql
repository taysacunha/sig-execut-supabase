DROP FUNCTION public.escala_trabalho_baixar_total(uuid,uuid,text,uuid,date,integer,text,text);
DO $patch$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text)'::regprocedure);
 n:=replace(d,'p_justificativa text)', 'p_justificativa text, p_origens uuid[] DEFAULT NULL::uuid[])');
 n:=replace(n,'DECLARE', 'DECLARE');
 n:=replace(n,'  RETURN existente;', $a$
  IF EXISTS(SELECT 1 FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id WHERE b.grupo_baixa_id=p_chave AND
   (b.status<>'ativo' OR (p_origens IS NOT NULL AND NOT b.origem_id=ANY(p_origens)) OR
    (p_modo<>'abatimento' AND h.natureza<>p_modo))) OR
   (SELECT sum(b.minutos) FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id
     WHERE b.grupo_baixa_id=p_chave AND h.natureza=CASE WHEN p_modo='abatimento' THEN 'credito' ELSE p_modo END) IS DISTINCT FROM p_minutos::bigint OR
   (p_modo='abatimento' AND (SELECT sum(b.minutos) FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id WHERE b.grupo_baixa_id=p_chave AND h.natureza='debito') IS DISTINCT FROM p_minutos::bigint) OR
   (p_origem IS NOT NULL AND EXISTS(SELECT 1 FROM public.escala_trabalho_baixas b JOIN public.escala_trabalho_horas h ON h.id=b.origem_id WHERE b.grupo_baixa_id=p_chave AND h.natureza=(SELECT natureza FROM public.escala_trabalho_horas WHERE id=p_origem) AND b.origem_id<>p_origem)) THEN
   RAISE EXCEPTION 'Esta operação já foi registrada com outros dados ou foi desfeita.';
  END IF;
  RETURN existente;$a$);
 n:=replace(n,'    AND (p_origem IS NULL', '    AND (p_origens IS NULL OR h.id=ANY(p_origens)) AND (p_origem IS NULL');
 IF n=d OR position('p_origens uuid[]' in n)=0 OR position('h.id=ANY(p_origens)' in n)=0 THEN RAISE EXCEPTION 'Trechos não encontrados'; END IF;
 EXECUTE n;
 d:=pg_get_functiondef('escala_trabalho_privado.excluir_definitivo(uuid,text)'::regprocedure);
 n:=replace(d,' PERFORM pg_advisory_xact_lock(hashtextextended(p_colaborador::text,741));', $a$
 LOCK TABLE public.escala_trabalho_lotes,public.escala_trabalho_horas,public.escala_trabalho_baixas,public.escala_trabalho_quitacoes_he,
  public.escala_trabalho_alocacoes,public.escala_trabalho_presenca_vinculos,public.escala_trabalho_presenca_operacoes,public.escala_trabalho_grupos_dia IN SHARE ROW EXCLUSIVE MODE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_colaborador::text,741));$a$);
 IF n=d THEN RAISE EXCEPTION 'Trecho de exclusão não encontrado'; END IF;
 EXECUTE n;
END $patch$;
DROP FUNCTION escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text);
CREATE FUNCTION public.escala_trabalho_baixar_total(p_chave uuid,p_colaborador uuid,p_modo text,p_origem uuid,p_dia date,p_minutos integer,p_motivo text,p_justificativa text,p_origens uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE sql SET search_path TO 'public' AS
$f$SELECT * FROM escala_trabalho_privado.baixar_total(p_chave,p_colaborador,p_modo,p_origem,p_dia,p_minutos,p_motivo,p_justificativa,p_origens)$f$;
REVOKE ALL ON FUNCTION escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text,uuid[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.escala_trabalho_baixar_total(uuid,uuid,text,uuid,date,integer,text,text,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION escala_trabalho_privado.baixar_total(uuid,uuid,text,uuid,date,integer,text,text,uuid[]) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.escala_trabalho_baixar_total(uuid,uuid,text,uuid,date,integer,text,text,uuid[]) TO authenticated,service_role;